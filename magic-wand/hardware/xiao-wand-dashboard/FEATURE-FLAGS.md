# Feature flags

The four large cards are Pointer smoothing, Holding still detection, Pointer
filtering and Touch to aim HUD. Other flags stay in compact wrapping rows below.
Smoothing has a purple **? Questioning** marker while Ethan compares it; the
separate ON/OFF value always comes from the running receiver.

Supported switches make a **temporary receiver-session trial** through the same
native settings controller as Settings and the MCP adapter. They do not edit saved
configuration. Reconnecting retains a trial; restarting Wand Receiver clears it.
Ask the agent to save a setting to keep it. A saved change clears that setting's
trial, including when its current effective value already matches.

Available trials are smoothing, holding still detection, pointer filtering,
rotation compensation, touch to aim HUD, nod/shake review gestures and V1 flick
scrolling when Control V1 is selected. The receiver supplies availability. Fixed
touch-follow, native drag/held-scroll ownership, vertical direction and the
automatic-click profile have no independent session switch. Wand Guide visibility
continues to use its normal saved Settings control.

The local observer forwards a bounded, same-origin boolean request through the
existing private settings mailbox. It shares the MCP request lock, refuses to
overwrite pending requests and waits for the matching native receipt. Missing
receipts stay unknown and are never automatically retried. Agent Flow recording
blocks dashboard trials. The observer does not open hardware or inject input.

Pointer smoothing is an 8 ms average of direct Sense movement. Holding still
detection rejects small shaky motion. Pointer filtering is the separate older
tuned path, with extra averaging, small-movement slack and a speed curve. Switching
that path off uses direct gyro movement. None changes the sensor report rate.

Current V3 scrolling is **hold to continue scrolling**: double click and hold the
second press, make a stroke to set scrolling speed, keep holding to continue, then
release to stop. A single press and hold remains native mouse dragging. The
separate V1 **Flick scrolling** uses an upward flick followed by a slow return,
without holding the mouse button; it is inactive under V3.

Sensor Hz, received motion reports per second and posted pointer events per second
are different counters. Resting or untouched pointer events can be zero while the
sensor is configured for 416 Hz. Periodic status reports keep the quiet connection
and button state known; they are not pointer moves. The receiver posts ordinary
macOS mouse events from accepted movement, without adding an output pacing timer
or inventing intermediate positions.
