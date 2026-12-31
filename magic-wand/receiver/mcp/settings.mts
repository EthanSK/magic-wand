// MCP adapter for the running receiver's own settings controller. Build with
// npm run mcp:build --workspace magic-wand, then run the emitted settings.mjs.
// It never opens hardware or edits a configuration store. — GPT-6.1 Sol
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod/v4";
import { constants, watch } from "node:fs";
import { open, link, unlink, stat } from "node:fs/promises";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { randomBytes } from "node:crypto";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { pathToFileURL } from "node:url";

/** Exposes values, availability and the native receipt without private device data. — GPT-6.1 Sol */
export class ReceiverSettingsClient {
    constructor(private readonly support: string, private readonly executable: string,
                private readonly verifyProcess = verifyReceiverProcess, private readonly timeoutMs = 5000) {}

    async read() {
        const status = runtimeSchema.parse(await readPrivateJSON(join(this.support, "status.json")));
        await this.verifyProcess(status.pid, this.executable);
        return status;
    }

    /** The native validator owns keys, types, ranges and availability; requests carry values only.
     * A private lock spans publication through receipt, so another MCP process cannot supersede it.
     * An unknown outcome is returned with its ID and must never be blindly replayed. — GPT-6.1 Sol */
    async change(settings: Record<string, boolean | number>, scope: "saved" | "session" = "saved") {
        const before = await this.read();
        const directory = await stat(this.support);
        if (!directory.isDirectory() || directory.uid !== process.getuid?.() || (directory.mode & 0o022)) {
            throw new Error("Receiver support directory is not private to this user.");
        }
        const id = randomBytes(16).toString("hex");
        const payload = JSON.stringify({ version: 1, id, settings, ...(scope === "session" ? { scope } : {}) });
        if (Buffer.byteLength(payload) > 1024) throw new Error("Settings request exceeds the native 1 KB limit.");
        const lockPath = join(this.support, "settings.mcp.lock");
        let lock;
        try { lock = await open(lockPath, "wx", 0o600); }
        catch { throw new Error("Another settings request is pending. Read its result before trying again."); }
        const temporaryPath = join(this.support, `.settings-${id}`);
        try {
            await lock.writeFile(JSON.stringify({ id, pid: process.pid }));
            const file = await open(temporaryPath, "wx", 0o600);
            try { await file.writeFile(payload); } finally { await file.close(); }
            return await this.publishAndObserve(temporaryPath, id, before.pid);
        } finally {
            await unlink(temporaryPath).catch(() => undefined);
            await lock.close();
            await unlink(lockPath);
        }
    }

    async receipt(id: string) {
        const status = await this.read();
        return status.settingsRequest?.id === id
            ? { outcome: "confirmed", receipt: status.settingsRequest, state: status }
            : { outcome: "unknown", id, reason: "The receiver retains only its latest receipt. Do not replay an unknown request.", state: status };
    }

    /** Listen before publishing and check again afterward to close the event race.
     * Hard-link publication refuses to replace an existing native request. — GPT-6.1 Sol */
    private publishAndObserve(temporaryPath: string, id: string, pid: number) {
        return new Promise<Awaited<ReturnType<ReceiverSettingsClient["receipt"]>>>((resolveResult, reject) => {
            let settled = false;
            const finish = (result?: Awaited<ReturnType<ReceiverSettingsClient["receipt"]>>, error?: unknown) => {
                if (settled) return;
                settled = true; clearTimeout(timer); listener.close();
                if (error) reject(error); else if (result) resolveResult(result);
            };
            const inspect = async (atDeadline = false) => {
                if (settled) return;
                const state = await this.read();
                if (state.pid !== pid) {
                    finish({ outcome: "unknown", id, reason: "Receiver restarted. Read the receipt before any retry.", state });
                } else if (state.settingsRequest?.id === id) {
                    finish({ outcome: "confirmed", receipt: state.settingsRequest, state });
                } else if (atDeadline) {
                    finish({ outcome: "unknown", id,
                        reason: "No matching receipt arrived before the deadline. Read the receipt; do not repeat the action.", state });
                }
            };
            const listener = watch(this.support, (_event, name) => {
                if (name === "status.json") void inspect().catch((error: unknown) => finish(undefined, error));
            });
            listener.on("error", (error) => finish(undefined, error));
            const timer = setTimeout(() => {
                // A missed directory event cannot erase a matching final receipt.
                // Use the same owner/ID checks; never replay the action.
                // Found and fixed by GPT-6.1 Sol.
                void inspect(true).catch((error: unknown) => finish(undefined, error));
            }, this.timeoutMs);
            void link(temporaryPath, join(this.support, "settings.request"))
                .then(() => inspect()).catch((error: unknown) => finish(undefined, error));
        });
    }
}

/** Register a thin stdio transport: one native settings owner, no second catalogue. — GPT-6.1 Sol */
export function createSettingsServer(client: ReceiverSettingsClient) {
    const server = new McpServer({ name: "wand-receiver", version: "1.0.0" }, { instructions: guide });
    const readAnnotations = { readOnlyHint: true, destructiveHint: false, openWorldHint: false };
    server.registerTool("settings_read", { description: "Read the running Wand Receiver's settings, availability, permissions and version. Does not launch it.",
        annotations: readAnnotations }, async () => protect(async () => result(await client.read())));
    server.registerTool("settings_change", { description: "Apply settings through the native Settings controller. Default scope saves; session scope is temporary until receiver restart for sessionSupported flags. Read settings_read first for keys, values and availability. Native validation supplies limits and per-key errors. Never replay an unknown outcome.",
        inputSchema: { settings: z.record(z.string().min(1).max(64), z.union([z.boolean(), z.number().int()])).refine((v) => Object.keys(v).length > 0 && Object.keys(v).length <= 16), scope: z.enum(["saved", "session"]).optional() },
        annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false } },
        async ({ settings, scope }) => protect(async () => {
            const changed = await client.change(settings, scope);
            return result(changed, changed.outcome !== "confirmed" || (changed.receipt !== undefined && Object.keys(changed.receipt.errors).length > 0));
        }));
    server.registerTool("settings_receipt", { description: "Look up a settings request ID after a timeout. Missing receipt means unknown, never permission to replay.",
        inputSchema: { id: z.string().regex(/^[0-9a-f]{32}$/) }, annotations: readAnnotations }, async ({ id }) => protect(async () => result(await client.receipt(id))));
    server.registerTool("settings_guide", { description: "Read the receiver's settings control and safety guide.", annotations: readAnnotations }, async () => ({ content: [{ type: "text", text: guide }] }));
    server.registerResource("settings-guide", "wand-receiver://settings/guide", { mimeType: "text/plain" }, async (uri) => ({ contents: [{ uri: uri.href, mimeType: "text/plain", text: guide }] }));
    return server;
}

/** Bound and validate the same-user native status before exposing only known fields. — GPT-6.1 Sol */
async function readPrivateJSON(path: string): Promise<unknown> {
    const file = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW);
    try {
        const info = await file.stat();
        if (!info.isFile() || info.uid !== process.getuid?.() || info.size > 131072 || (info.mode & 0o022)) throw new Error("Unsafe receiver status file.");
        return JSON.parse(await file.readFile("utf8"));
    } finally { await file.close(); }
}

/** A stale status must not silently target another process or open the app. — GPT-6.1 Sol */
async function verifyReceiverProcess(pid: number, executable: string) {
    const { stdout } = await promisify(execFile)("/bin/ps", ["-p", String(pid), "-o", "comm="], { timeout: 2000 });
    if (stdout.trim() !== executable) throw new Error("Receiver is stopped or status belongs to another executable.");
}

function result(value: object, isError = false) {
    return { content: [{ type: "text" as const, text: JSON.stringify(value) }], isError };
}

/** Keep filesystem paths and process details out of MCP failures. — GPT-6.1 Sol */
async function protect(action: () => Promise<ReturnType<typeof result>>) {
    try { return await action(); }
    catch { return result({ outcome: "unavailable", reason: "Receiver settings could not be accessed. The app must be running with a valid private status file and no pending request lock. Inspect the local receiver before retrying a change." }, true); }
}

const settingValues = z.record(z.string(), z.union([z.boolean(), z.number().int()]));

const runtimeSchema = z.object({
    pid: z.number().int().positive(), updatedAt: z.string(),
    versions: z.object({ receiver: z.string(), build: z.string(), controlCode: z.string() }),
    ready: z.boolean(), connected: z.boolean(), device: z.string(), transport: z.string(), recording: z.boolean(),
    accessibility: z.boolean(), bluetoothAuthorization: z.number(), actionsPaused: z.boolean(),
    touchFollow: z.object({ required: z.boolean(), hasVerticalInversion: z.boolean() }),
    directPointerSmoothing: z.boolean(),
    pointerCatchup: z.boolean().optional(),
    pointerOutputInterpolation: z.boolean().optional(),
    // Read the same runtime flags shown in Diagnostics. Older receivers may omit
    // them; absence is unknown, never an invented false default. — GPT-6.1 Sol
    directPointerStillnessRejection: z.boolean().optional(),
    pointerPath: z.enum(["direct", "tuned"]).optional(),
    nativeMouseDrag: z.boolean().optional(),
    hasDoubleClickHoldScroll: z.boolean().optional(),
    guideVisible: z.boolean().optional(),
    options: z.object({ controlVersion: z.number().int(), flickScroll: z.boolean(), quietMouseHold: z.boolean(),
        reviewAxisGestures: z.boolean(), orientationCompensation: z.boolean() }).optional(),
    experiment: z.object({ sensorHz: z.number().optional(), readingsPerSecond: z.number().optional(),
        reportsPerSecond: z.number().optional(), pointerEventsPerSecond: z.number().optional(), manualClickApplied: z.boolean().optional() }).optional(),
    inputExecution: z.object({ dedicated: z.boolean() }).optional(),
    speechInputs: z.object({ hasBottomRightD6: z.boolean(), hasWireSpeech: z.boolean(), speechPin: z.string().optional(), hudPin: z.string().optional() }),
    settings: z.object({
        values: settingValues,
        unavailable: z.record(z.string(), z.string()),
        defaults: settingValues.optional(),
        sessionSelectable: z.array(z.string()).optional(),
        sessionSupported: z.array(z.string()).optional(),
        sessionOnly: z.array(z.string()).optional(),
        // Never reorder or skip a row in the native catalogue. If a future
        // format is unfamiliar, omit it and keep the older settings usable.
        resetValues: settingValues.optional().catch(undefined),
        trailTarget: z.enum(["mouseTrailLook", "recordingTrailLook", "hudTrailLook"]).optional().catch(undefined),
        trailLooks: z.array(z.object({
            id: z.string().regex(/^[a-z][a-z0-9-]{0,31}$/),
            name: z.string().max(64).refine(name => name.trim().length > 0),
        })).min(1).max(32).refine(rows => new Set(rows.map(row => row.id)).size === rows.length)
            .optional().catch(undefined),
    }),
    settingsRequest: z.object({ id: z.string(), applied: z.array(z.string()), errors: z.record(z.string(), z.string()) }).optional(),
});

const guide = `Wand Receiver settings control. Read settings_read before changing anything. Its values and availability come from the running native controller; configuration files are never a second agent store. Changes may affect live pointer and click behaviour, so avoid changes during user input or recording. Preserve existing choices unless the user's task authorizes a change. settings_change returns a native receipt with per-key applied/errors; requests are not transactional. An unknown result must be checked with settings_receipt and must never be blindly replayed. Only the latest receipt is retained. A stale settings.mcp.lock after a crashed adapter requires inspecting its recorded PID and request ID before cleanup. This adapter does not launch, restart or connect hardware, start recordings, alter axes or firmware, expose transcripts, or control the diagnostics window. Native Settings and menu actions share this controller. Wider diagnostic/window operations remain outside this adapter.
When present, settings.trailTarget names the current mode's setting. Look 0 follows the mode default. Other values start at 1 in settings.trailLooks order. settings.resetValues shows the saved choices behind session overrides.`;

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
    const support = join(homedir(), "Library", "Application Support", "WandReceiver");
    const executable = join(homedir(), "Applications", "Wand Receiver.app", "Contents", "MacOS", "WandReceiver");
    await createSettingsServer(new ReceiverSettingsClient(support, executable)).connect(new StdioServerTransport());
}
