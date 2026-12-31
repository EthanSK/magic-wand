# Checking a control across Receiver and Debug

## When a switch depends on another app

Pass an isolated status sample through [ActionControl.state](../../../../magic-wand/hardware/xiao-wand-dashboard/bridge.py) into [receiverFeatures](../../../../magic-wand/hardware/xiao-wand-dashboard/model.mjs). Start at the native status shape. Making the final feature dictionary by hand can hide a field lost in transit.

Exercise support present, absent and explicitly false. Check the explanation and the saved choice separately. Use one shared fixture for Chrome and the embedded window. Change the option once in each, check that the other view follows and count the actual writes. Check that related shortcuts keep their settings.

Self-improved — 2026-12-31. The gesture model passed in isolation while the bridge dropped the support field. See the Current app gesture tests in [the bridge suite](../../../../magic-wand/hardware/xiao-wand-dashboard/test_bridge.py) and [the dashboard suite](../../../../magic-wand/tests/xiao-wand-dashboard.test.mjs).

## When a native preview opens from the page

On the isolated idle Mac, check the hidden case first. For the visible case, let the harness process its own AppKit window events. Verify that the panel is visible to macOS and the page reports `document.visibilityState === "visible"` before clicking the real button. Keep the foreground and input guards in place. Do not override the page's visibility or activate another app.

Self-improved — 2026-12-31. In the Try a trail test, a key panel still reported a hidden page after a longer wait. Processing AppKit events delivered the visibility change. The visible button then opened the sampler, all 11 choices worked and the original foreground app stayed in front. A direct call to the native handler alone would miss the button path in [the preview module](../../../../magic-wand/hardware/xiao-wand-dashboard/trail-preview.mjs).
