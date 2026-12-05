# Board-side transfer and checks

Use this for moving an already assembled Magic Wand loom to a replacement XIAO. It is a physical-work checklist for the user, not authority for an agent to reconnect, flash or restart hardware.

## Before removing a wire

- Disconnect USB and unplug the battery at its connector. Keep the battery itself away from the iron; never desolder an energised battery lead.
- Identify both board variants and use their exact [official Seeed pinout](https://wiki.seeedstudio.com/XIAO_BLE/). Match printed labels, not an assumed left/right view. Check the underside battery pads separately; do not substitute 3V3 or USB 5V for BAT+.
- Photograph both board sides clearly and label every wire by its old pad, including separate leads sharing GND. Keep the original images private. Verify obscured pads with continuity while unpowered; do not infer a colour from the fact that a switch worked.
- Preserve the switch ends, sensor plug, ground junctions and cable lengths. For a like-for-like replacement, transfer to the same labels. A different pin plan needs a separately agreed firmware/profile change.

## Move the board ends

1. Secure both boards and make the destination map readable. Move one wire at a time. If the loom cannot reach both boards, label and park each freed end separately so it cannot be confused or short another lead.
2. Use flux and a clean, tinned iron. Melt the existing joint before gently lifting the wire; never pull on a solid joint or use the wire to lever a pad off the board. If it will not release promptly, stop and let it cool before trying again.
3. Clear excess solder with suitable wick or a solder sucker as needed. Lightly tin the wire and destination pad, join them, and hold still until cool. Keep bare conductor short and insulate exposed splices. Do not leave loose input leads touching other contacts.
4. Leave the disconnected battery socket lead until last, check each polarity independently, and solder its bare ends to the exact BAT pads. Do not rely on red/black conventions for unrelated signal or sensor cables.
5. Check that insulated wires have slack and do not bear against the conductive carbon rod, a sharp edge, keeper or switch mechanism. Plastic holders do not replace electrical insulation.

If work at a Choc socket becomes necessary, its plastic can soften and release the contact. A moved contact or warped socket needs replacement; resoldering the loose metal into softened plastic does not restore its fit. Board-side transfer should normally leave those sockets untouched.

## Before power, then only the authorised test

- With USB and battery disconnected, inspect for lifted pads, stray strands and bridges. Check each wire reaches its intended pad and each shared ground still connects. Check for an unintended persistent low-resistance short between BAT+, GND and 3V3, and adjacent pads; component paths and a brief capacitor-charging beep can require interpretation.
- Verify the unplugged battery connector's polarity against the board-side socket with a meter in voltage mode before mating it. Never put a meter in continuity/resistance mode across a live battery. Do not connect power while polarity or a suspected short is unresolved.
- Identify passive switch contacts unpowered: COM connects to NO only while pressed and, for a switch with a working NC contact, to NC while released. Do not feed a passive OP1 contact from 3V3. The touch module is different and needs its verified power, ground and signal connections.
- When a test is authorised through the private workflow, check each input against the selected firmware's expected resting and actuated levels. Then check reception in Wand Receiver and the intended Mac action separately. Follow the [matching R58 evidence](../../../../magic-wand/device/sense/README.md#r58-key-holder-inputs-firmware-14) only for that build.
- Report soldering complete, continuity checked, powered input detected, receiver event seen and user-accepted behaviour as separate outcomes. A source edit or successful firmware build proves none of the physical checks.
