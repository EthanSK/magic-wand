// Exercise the typed MCP adapter with a disposable native mailbox. No app,
// hardware or user configuration is touched. — GPT-6.1 Sol
import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, writeFile, readFile, rename, unlink, rm, access, symlink } from "node:fs/promises";
import { existsSync, watch } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ReceiverSettingsClient, createSettingsServer } from "../build.noindex/agent-control/settings.mjs";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";

async function fixture(run) {
    const directory = await mkdtemp(join(tmpdir(), "wand-mcp-"));
    const state = { pid: 123, updatedAt: new Date().toISOString(), versions: { receiver: "1.3.0", build: "210", controlCode: "fixture" },
        ready: true, connected: true, device: "sense", transport: "BLE", recording: false, accessibility: true, bluetoothAuthorization: 3,
        actionsPaused: false, touchFollow: { required: true, hasVerticalInversion: false }, directPointerSmoothing: false,
        speechInputs: { hasBottomRightD6: true, hasWireSpeech: true },
        settings: { values: { wandGuide: false }, unavailable: {} }, privateTranscript: "must never escape" };
    const save = async () => {
        const temporary = join(directory, "new-status");
        await writeFile(temporary, JSON.stringify(state), { mode: 0o600 });
        await rename(temporary, join(directory, "status.json"));
    };
    await save();
    // Use the real five-second receipt budget while native compilers contend
    // for the scheduler. A shorter fixture deadline creates false failures.
    // This changes no production wait. Found and fixed by GPT-6.1 Sol.
    const client = new ReceiverSettingsClient(directory, "fixture", async (pid) => assert.equal(pid, 123));
    try { await run({ directory, state, save, client }); }
    finally { await rm(directory, { recursive: true, force: true }); }
}

test("official MCP discovery and reads exclude unknown private fields", async () => fixture(async ({ client, state, save }) => {
    const server = createSettingsServer(client);
    const agent = new Client({ name: "test", version: "1" });
    const [a, b] = InMemoryTransport.createLinkedPair();
    await server.connect(a); await agent.connect(b);
    try {
        const listed = await agent.listTools();
        assert.deepEqual(listed.tools.map((tool) => tool.name).sort(), ["settings_change", "settings_guide", "settings_read", "settings_receipt"]);
        assert.match(agent.getInstructions(), /same native controller|native controller/);
        const read = await agent.callTool({ name: "settings_read", arguments: {} });
        assert.equal(read.isError, false);
        assert.doesNotMatch(JSON.stringify(read), /must never escape|privateTranscript/);
        assert.equal(JSON.parse(read.content[0].text).directPointerStillnessRejection,undefined);
        const previous = JSON.parse(read.content[0].text).settings;
        assert.equal(previous.trailTarget, undefined);
        assert.equal(previous.trailLooks, undefined);
        assert.equal(previous.resetValues, undefined);
        const looks = [{id:"electricity",name:"Electricity"}, {id:"fire",name:"Recording fire"}];
        Object.assign(state.settings, {
            values: {hudTrailLook:2, mouseTrailLook:0, recordingTrailLook:0},
            trailTarget: "hudTrailLook",
            trailLooks: looks.map(look => ({...look, privateTranscript:"must never escape"})),
            sessionOnly:["hudTrailLook"],
            resetValues:{hudTrailLook:1},
        });
        Object.assign(state,{directPointerStillnessRejection:true,pointerPath:'direct',nativeMouseDrag:true,hasDoubleClickHoldScroll:true,guideVisible:false,
            options:{controlVersion:3,flickScroll:false,quietMouseHold:false,reviewAxisGestures:false,orientationCompensation:true},
            experiment:{sensorHz:416,reportsPerSecond:0,pointerEventsPerSecond:0,manualClickApplied:true,label:'must never escape'}});
        await save();
        const live=await agent.callTool({name:'settings_read',arguments:{}}),flags=JSON.parse(live.content[0].text);
        assert.equal(flags.directPointerStillnessRejection,true);assert.equal(flags.hasDoubleClickHoldScroll,true);assert.equal(flags.options.quietMouseHold,false);assert.equal(flags.experiment.sensorHz,416);
        assert.equal(flags.settings.trailTarget,"hudTrailLook");
        assert.deepEqual(flags.settings.trailLooks, looks);
        assert.equal(flags.settings.values[flags.settings.trailTarget],2);
        assert.deepEqual(flags.settings.resetValues,{hudTrailLook:1});
        assert.doesNotMatch(JSON.stringify(live),/must never escape|privateTranscript|label/);
        // Preserve existing settings on unfamiliar metadata. Dropping just the
        // bad row would assign the wrong trail to every subsequent value.
        for (const invalid of [looks[0], {id:"not a key",name:"Unknown"}, {id:"blank",name:" "}]) {
            state.settings.trailLooks = [looks[0], invalid, looks[1]];
            state.settings.trailTarget = "unknown";
            state.settings.resetValues = {hudTrailLook:"must never escape"};
            await save();
            const fallback = await client.read();
            assert.equal(fallback.settings.values.hudTrailLook, 2);
            assert.equal(fallback.settings.trailLooks, undefined);
            assert.equal(fallback.settings.trailTarget, undefined);
            assert.equal(fallback.settings.resetValues, undefined);
        }
        const resources = await agent.listResources();
        assert.equal(resources.resources[0].uri, "wand-receiver://settings/guide");
        assert.match(JSON.stringify(await agent.readResource({ uri: resources.resources[0].uri })), /unknown/);
    } finally { await agent.close(); await server.close(); }
}));

// The native receiver also checks the mailbox on its heartbeat. On macOS a
// freshly watched fixture directory can deliver no events at all, leaving a
// real settings.request unread. Model one heartbeat inside the receipt window.
// Both paths claim the same file once. No change to the client or its timeout.
// Found and fixed by GPT-6.3 Astra.
function serveRequest(directory, respond) {
    const path = join(directory, "settings.request");
    let handling = false;
    async function take() {
        if (handling || !existsSync(path)) return;
        handling = true;
        const request = JSON.parse(await readFile(path, "utf8"));
        await unlink(path);
        await respond(request);
    }
    const listener = watch(directory, take);
    const heartbeat = setTimeout(take, 1000);
    return { close() { clearTimeout(heartbeat); listener.close(); } };
}

test("native receipt confirms the action through directory events", async () => fixture(async ({ directory, state, save, client }) => {
    const listener = serveRequest(directory, async request => {
        state.settings.values.wandGuide = request.settings.wandGuide;
        state.settingsRequest = { id: request.id, applied: ["wandGuide"], errors: {} };
        await save();
    });
    try {
        const changed = await client.change({ wandGuide: true });
        assert.equal(changed.outcome, "confirmed",JSON.stringify(changed));
        assert.equal(changed.state.settings.values.wandGuide, true);
        assert.deepEqual(changed.receipt.applied, ["wandGuide"]);
        await assert.rejects(access(join(directory, "settings.mcp.lock")));
    } finally { listener.close(); }
}));

for (const restarted of [false,true]) test(restarted ? "a final receipt from a restarted native owner stays unknown" : "a matching final native receipt is confirmed when its directory notification was missed", async () => fixture(async ({directory,client})=>{
    const ordinaryRead=client.read.bind(client);
    const began=performance.now();
    // Model a native status publication visible to the final read without a
    // corresponding directory event. The request is still published normally.
    // Found and fixed by GPT-6.1 Sol.
    client.read=async()=>{
        const state=await ordinaryRead();
        if(performance.now()-began<4990)return state;
        const request=JSON.parse(await readFile(join(directory,'settings.request'),'utf8'));
        return {...state,pid:restarted ? state.pid+1:state.pid,settings:{...state.settings,values:{...state.settings.values,wandGuide:true}},
            settingsRequest:{id:request.id,applied:['wandGuide'],errors:{}}};
    };
    const changed=await client.change({wandGuide:true});
    assert.equal(changed.outcome,restarted ? 'unknown':'confirmed');
    if(restarted)assert.match(changed.reason,/Receiver restarted/);
    else {
        assert.deepEqual(changed.receipt.applied,['wandGuide']);
        assert.equal(changed.state.settings.values.wandGuide,true);
    }
}));

test("existing request is not overwritten; timeouts remain unknown without replay", async () => fixture(async ({ directory, client }) => {
    const path = join(directory, "settings.request");
    await writeFile(path, "original", { mode: 0o600 });
    await assert.rejects(client.change({ wandGuide: true }));
    assert.equal(await readFile(path, "utf8"), "original");
    await unlink(path);
    const changed = await client.change({ wandGuide: true });
    assert.equal(changed.outcome, "unknown");
    const request = JSON.parse(await readFile(path, "utf8"));
    assert.equal(request.id, changed.id);
    assert.equal((await client.receipt(changed.id)).outcome, "unknown");
}));

test("MCP session scope reaches the native mailbox and returns session readback", async () => fixture(async ({ directory, state, save, client }) => {
    state.settings={values:{pointerSmoothing:true},unavailable:{},sessionSupported:['pointerSmoothing'],sessionOnly:[]};await save();
    const server=createSettingsServer(client),agent=new Client({name:'test',version:'1'});
    const [a,b]=InMemoryTransport.createLinkedPair();await server.connect(a);await agent.connect(b);
    const listener=serveRequest(directory,async request=>{
        assert.equal(request.scope,'session');assert.deepEqual(request.settings,{pointerSmoothing:false});
        state.settings.values.pointerSmoothing=false;state.settings.sessionOnly=['pointerSmoothing'];
        state.settingsRequest={id:request.id,applied:['pointerSmoothing'],errors:{}};await save();
    });
    try{
        const changed=await agent.callTool({name:'settings_change',arguments:{settings:{pointerSmoothing:false},scope:'session'}});
        assert.equal(changed.isError,false,JSON.stringify(changed));const value=JSON.parse(changed.content[0].text);
        assert.equal(value.outcome,'confirmed');assert.deepEqual(value.state.settings.sessionOnly,['pointerSmoothing']);
    }finally{listener.close();await agent.close();await server.close();}
}));

test("status symlinks and stale target processes are refused", async () => fixture(async ({ directory, client }) => {
    await rename(join(directory, "status.json"), join(directory, "real-status"));
    await symlink(join(directory, "real-status"), join(directory, "status.json"));
    await assert.rejects(client.read());
    await unlink(join(directory, "status.json"));
    await rename(join(directory, "real-status"), join(directory, "status.json"));
    const stale = new ReceiverSettingsClient(directory, "fixture", async () => { throw Error("stopped"); });
    await assert.rejects(stale.read());
}));
