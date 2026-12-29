# Let people drag a custom window header with Magic Wand

If a standard title bar fits, use it. For a custom header, keep your existing
layout and mark the part that already moves the window. There’s no extra bar,
plugin, app list or background service to add.

## Mark the drag target

Give the element that receives the press the macOS Accessibility identifier
`MagicWand.WindowDrag`. A label is what a person hears. Keep it meaningful and
separate from the identifier. If you already use the identifier for something
else, put the marker on a dedicated drag view in the same space.

Here’s an AppKit example for the non-interactive part of a custom title.
Set the role and label on your view when you create it. Localise the label.

```swift
import AppKit

final class WindowGrip: NSView {
    override func acceptsFirstMouse(for event: NSEvent?) -> Bool { true }

    override func mouseDown(with event: NSEvent) {
        window?.performDrag(with: event)
    }
}

@MainActor
func makeGrip(title: String) -> WindowGrip {
    let grip = WindowGrip()
    grip.setAccessibilityElement(true)
    grip.setAccessibilityRole(.group)
    grip.setAccessibilityLabel(title)
    grip.setAccessibilityIdentifier("MagicWand.WindowDrag")
    return grip
}
```

In SwiftUI, apply `.accessibilityIdentifier("MagicWand.WindowDrag")` to the
actual drag target if it already handles a window drag. You can also wrap the
AppKit view in `NSViewRepresentable`. Keep it out of the bounds of buttons,
fields and the scrolling content. Don’t hide the target from Accessibility or
put the identifier on a container that could pass it to its children.

## What happens on the first hold

With **Drag window headers** enabled in the touch Wand’s **Hold to scroll**
mode and dragging on, the Receiver checks the element under the original
press, even away from the top of the window. It sends an ordinary mouse drag
to the app. Your app still decides what moves. The marker alone doesn’t make
a view draggable.

Use a visible element in a normal, non-full-screen Mac window. The Receiver
checks the exact identifier, the hit bounds and the same front window at
that point. Marking an ancestor, a whole window, list, scroll area or web page
doesn’t turn its contents into drag targets. Edges, sliders and scroll bars
keep their own controls. A late answer can’t reclaim a scroll already in
progress. Older Receivers and an off switch leave ordinary hit detection in
place.

## Check your app

1. Check the running app and Receiver versions. Custom drag markers
   require Wand Receiver 1.3.124 (335) or later. With the window inactive,
   drag the title with a mouse on the first press.
2. In Accessibility Inspector, point at the title and the empty area beside it.
   Check that the marked element wins the hit test there. Check neighbouring
   controls and the first row of content separately.
3. Move the Wand as soon as you press, then release. Repeat with a short
   hold before moving. Check scrolling, buttons and resize
   edges at the smallest window size and after resizing. Turn **Drag window
   headers** off and check that the marker no longer supplies a drag.

The [Receiver’s header check](receiver/Sources/WandHeaderProbe.swift) owns
the marker. [Hey Mac](https://github.com/EthanSK/hey-mac/blob/main/Sources/HChatAppearance.swift)
shows the title, waveform and Settings button sharing one row.
