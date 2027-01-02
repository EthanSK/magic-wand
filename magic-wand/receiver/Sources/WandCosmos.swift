// A single scene for all displays. Its light follows the ellipse the hand
// draws. No screen pixels are sampled, even in the black hole's lens.
import CoreGraphics
import Foundation
import MetalKit

final class WandCosmos {
    struct Exposure {
        let lap, time, seed, turn: Float
        let thread: CGPoint
        let size: Int
        var world: SIMD4<Float> = .zero
        var history: SIMD4<Float> = .zero
        var element: Float = 0
        var living: Bool = false
        var intensity: Float = 0
        var page: Int? = nil
        var wildlife = false
        // Keep the four-vector layout used by the renderer and offscreen
        // probes. Low two bits are the element, 0 in the high bits means
        // legacy, 1 the opening, 2...1025 the successive chapters.
        var sceneKey: Float { element + (page.map { Float(4 * ($0 + 2)) } ?? 0) }
    }

    // Compiling, decoding and waiting for the GPU happen only on this
    // dedicated worker. A busy GPU skips a picture, never a pointer move.
    final class Renderer {
        private let queue: MTLCommandQueue
        private let pipeline: MTLComputePipelineState
        private let sun, planet: MTLTexture
        private var surface: MTLTexture?
        private let space = CGColorSpace(name: CGColorSpace.sRGB)!
        init?(directory:URL) throws {
            guard let device = MTLCreateSystemDefaultDevice(),
                  let queue = device.makeCommandQueue() else { return nil }
            self.queue = queue
            var source = "#include <metal_stdlib>\nusing namespace metal;\n"
            for part in ["Beyond","Cosmos"] {
                source += try String(contentsOf:directory.appendingPathComponent(part+".metal"),encoding:.utf8)+"\n"
            }
            let library = try device.makeLibrary(source:source, options:nil)
            guard let draw = library.makeFunction(name:"wandCosmos") else { return nil }
            pipeline = try device.makeComputePipelineState(function:draw)
            let loader = MTKTextureLoader(device:device)
            func map(_ name:String) throws -> MTLTexture {
                try loader.newTexture(URL:directory.appendingPathComponent(name+".png"),
                                      options:[.SRGB:true,.generateMipmaps:true,.textureUsage:MTLTextureUsage.shaderRead.rawValue])
            }
            sun = try map("Sun")
            planet = try map("World")
        }
        private(set) var gpuMilliseconds: Double?
        func render(_ shot:Exposure) -> CGImage? {
            gpuMilliseconds = nil
            let n = min(512,max(192,(shot.size+63) & ~63))
            if surface?.width != n {
                let spec = MTLTextureDescriptor.texture2DDescriptor(pixelFormat:.rgba8Unorm,width:n,height:n,mipmapped:false)
                spec.storageMode = .shared
                spec.usage = .shaderWrite
                surface = queue.device.makeTexture(descriptor:spec)
            }
            guard let image = surface, let buffer = queue.makeCommandBuffer(),
                  let encoder = buffer.makeComputeCommandEncoder() else {return nil}
            var uniforms = (SIMD4<Float>(shot.lap,shot.time,shot.seed,shot.turn),
                            SIMD4<Float>(Float(shot.thread.x),Float(shot.thread.y),shot.sceneKey,shot.wildlife && shot.element == 2 ? -1 : (shot.living ? 1 + min(1,max(0,shot.intensity)) : 0)),shot.world,shot.history)
            encoder.setComputePipelineState(pipeline)
            encoder.setBytes(&uniforms,length:MemoryLayout.size(ofValue:uniforms),index:0)
            encoder.setTexture(sun,index:0)
            encoder.setTexture(planet,index:1)
            encoder.setTexture(image,index:2)
            encoder.dispatchThreads(MTLSize(width:n,height:n,depth:1),threadsPerThreadgroup:MTLSize(width:8,height:8,depth:1))
            encoder.endEncoding()
            buffer.commit()
            buffer.waitUntilCompleted()
            guard buffer.status == .completed else {return nil}
            // Command execution only. CPU queueing, copying the finished image
            // and the system compositor are outside this interval.
            if buffer.gpuStartTime > 0 && buffer.gpuEndTime > buffer.gpuStartTime {
                gpuMilliseconds = (buffer.gpuEndTime - buffer.gpuStartTime) * 1000
            }
            // Hand Core Animation one immutable snapshot. Never mutate a
            // shared backing that could still be on the other screen.
            var pixels = Data(count:n*n*4)
            pixels.withUnsafeMutableBytes { dst in
                image.getBytes(dst.baseAddress!,bytesPerRow:4*n,from:MTLRegionMake2D(0,0,n,n),mipmapLevel:0)
            }
            guard let provider = CGDataProvider(data:pixels as CFData) else {return nil}
            return CGImage(width:n,height:n,bitsPerComponent:8,bitsPerPixel:32,bytesPerRow:4*n,space:space,
                           bitmapInfo:CGBitmapInfo(rawValue:CGImageAlphaInfo.premultipliedLast.rawValue),
                           provider:provider,decode:nil,shouldInterpolate:true,intent:.defaultIntent)
        }
    }

    private let worker = DispatchQueue(label:"Wand.Cosmos",qos:.userInitiated)
    private var renderer: Renderer? // worker only
    private var current: CGImage?
    private(set) var visibleExposure: Exposure?
    private(set) var gpuMilliseconds: Double?
    private(set) var pictureNumber: UInt = 0
    private(set) var failed = false
    private var cast: Int?
    private var busy = false, unavailable = false
    private var generation: UInt = 0
    private var last = -Double.infinity
    // First use used to expose the flat cloud for the whole pipeline compile.
    // Start once, at trail wake. Keep the main and input lanes out of this work.
    private var warming = false
    func prepare() {
        guard !warming, let directory = Bundle.main.resourceURL?.appendingPathComponent("SpellArt") else { return }
        warming = true
        worker.async { [weak self] in
            guard let self, self.renderer == nil else { return }
            self.renderer = try? Renderer(directory:directory)
        }
    }
    func clear() {
        if cast != nil {generation &+= 1}
        cast = nil
        current = nil
        visibleExposure = nil
        gpuMilliseconds = nil
        failed = unavailable
        last = -.infinity
    }
    func picture(_ exposure: Exposure, cast id:Int, at now:Double) -> CGImage? {
        if cast != id {clear(); cast=id}
        guard !unavailable, !busy, now-last >= 1.0/60.0-0.0005,
              let directory=Bundle.main.resourceURL?.appendingPathComponent("SpellArt") else {return current}
        busy = true
        last = now
        let ticket = generation
        worker.async { [weak self] in
            guard let self else {return}
            let frame = autoreleasepool { () -> CGImage? in
                if self.renderer == nil { self.renderer = try? Renderer(directory:directory) }
                return self.renderer?.render(exposure)
            }
            let missing = self.renderer == nil
            let elapsed = self.renderer?.gpuMilliseconds
            DispatchQueue.main.async { [weak self] in
                guard let self else {return}
                busy = false
                guard ticket == generation else {return}
                unavailable = missing
                failed = frame == nil
                // A failed draw returns to the live vector world. Never leave
                // a frozen photograph or its GPU reading over a moving sky.
                current = frame
                visibleExposure = frame == nil ? nil : exposure
                gpuMilliseconds = frame == nil ? nil : elapsed
                if frame != nil { pictureNumber &+= 1 }
            }
        }
        return current
    }
}
