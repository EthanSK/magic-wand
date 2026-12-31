// Build-time entry point for trail_samples.py. Ethan wants to compare
// trails in the browser without changing his live trail. Animate the same
// synthetic stroke through every real native choice. — GPT-6.3 Astra
import ImageIO

private enum TrailSamples {
    static let width = 512, height = 192, columns = 6, frames = 60, fps = 30

    static func render(in folder: URL) throws {
        let choices = WandTrailSample.choices
        var total = 0
        for choice in choices {
            guard let id = choice["id"], id.range(of: "^[a-z][a-z0-9-]{0,31}$", options: .regularExpression) != nil
            else { throw CocoaError(.fileWriteInvalidFileName) }
            let data = try autoreleasepool { try sheet(id) }
            total += data.length
            try data.write(to: folder.appendingPathComponent(id + ".jpg"), options: .atomic)
        }
        // The client decodes a single sheet. Keep the complete set small
        // enough for a Receiver update even as the gallery grows.
        guard total < 6 * 1024 * 1024 else { throw CocoaError(.fileWriteOutOfSpace) }
        let catalogue: [String: Any] = ["choices": choices, "width": width, "height": height,
                                       "columns": columns, "frames": frames, "fps": fps]
        let data = try JSONSerialization.data(withJSONObject: catalogue, options: .sortedKeys)
        try data.write(to: folder.appendingPathComponent("manifest.json"), options: .atomic)
        print("Rendered \(choices.count) trail samples (\(total) bytes)")
    }

    private static func sheet(_ id: String) throws -> NSMutableData {
        let rows = frames / columns
        let bitmap = CGContext(data: nil, width: width * columns, height: height * rows,
                               bitsPerComponent: 8, bytesPerRow: 0, space: CGColorSpace(name: CGColorSpace.sRGB)!,
                               bitmapInfo: CGImageAlphaInfo.noneSkipLast.rawValue)!
        bitmap.setFillColor(red: 0.027, green: 0.046, blue: 0.076, alpha: 1)
        bitmap.fill(CGRect(x: 0, y: 0, width: bitmap.width, height: bitmap.height))
        bitmap.translateBy(x: 0, y: CGFloat(bitmap.height))
        bitmap.scaleBy(x: 1, y: -1)
        let sample = WandTrailSample(), root = CALayer()
        root.frame = CGRect(x: 0, y: 0, width: width, height: height)
        let ink = WandLightStreams.Ink(root)
        // Warm up before frame zero. Match the native 60 Hz simulation
        // even though only every other frame goes into the gallery.
        for i in (-frames)..<(2 * frames) {
            let t = Double(i) / Double(2 * fps), a = .pi * t
            let point = CGPoint(x: 256 + 190 * sin(a), y: 96 + 55 * sin(2 * a + 0.55))
            var frame = WandLightStreams.Frame()
            _ = sample.draw(id, point: point, at: t + 2, in: &frame)
            precondition(frame.charge == nil && frame.sky == nil && frame.wildTime == nil)
            CATransaction.begin()
            CATransaction.setDisableActions(true)
            ink.show(frame, scale: 1)
            CATransaction.commit()
            guard i >= 0, i.isMultiple(of: 2) else { continue }
            let n = i / 2
            bitmap.saveGState()
            bitmap.translateBy(x: CGFloat(n % columns * width), y: CGFloat(n / columns * height))
            bitmap.clip(to: root.bounds)
            root.render(in: bitmap)
            bitmap.restoreGState()
        }
        let bytes = NSMutableData()
        guard let image = bitmap.makeImage(),
              let dest = CGImageDestinationCreateWithData(bytes, "public.jpeg" as CFString, 1, nil)
        else { throw CocoaError(.fileWriteUnknown) }
        CGImageDestinationAddImage(dest, image, [kCGImageDestinationLossyCompressionQuality: 0.91] as CFDictionary)
        guard CGImageDestinationFinalize(dest) else { throw CocoaError(.fileWriteUnknown) }
        return bytes
    }
}

try TrailSamples.render(in: URL(fileURLWithPath: CommandLine.arguments[1], isDirectory: true))
