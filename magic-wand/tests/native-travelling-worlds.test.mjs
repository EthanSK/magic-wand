import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync, rmSync, writeFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawnSync} from 'node:child_process';

test('the native Metal renderer hands off between six different laws without a blank or a cut',
    {skip:process.platform!=='darwin'},t=>{
  const root=fileURLToPath(new URL('../receiver/',import.meta.url));
  const dir=mkdtempSync(join(tmpdir(),'wand-skies-'));
  try {
    const code=join(dir,'main.swift');
    writeFileSync(code,`import Metal
import Foundation
let url = URL(fileURLWithPath:CommandLine.arguments[1],isDirectory:true)
guard MTLCreateSystemDefaultDevice() != nil else { exit(77) }
let renderer = try WandCosmos.Renderer(directory:url)!
for element:Float in [0,1,2] {
    func pixels(_ page:Int?, id:Int = 279, next:Int = 279, age:Float = 0, seed:Float = 0.318, time:Float = 5, lap:Float = 23.99, safari:Bool = false) -> Data {
        let shot = WandCosmos.Exposure(lap:lap, time:time, seed:seed, turn:-1, thread:.zero,
                   size:192, world:SIMD4(Float(id),Float(next),age,lap < 23 ? 0 : 1), element:element,
                   living:element==0, intensity:0.6, page:page, wildlife:safari)
        let frame = renderer.render(shot)!
        let pixels = frame.dataProvider!.data! as Data
        precondition(pixels[3] == 0 && pixels[(96*192+96)*4+3] == 255)
        return pixels
    }
    let herd = pixels(-1,lap:12,safari:true)
    precondition((herd != pixels(-1,lap:12)) == (element == 2))
    precondition(herd != pixels(-1,time:5.35,lap:12,safari:true))
    precondition(herd != pixels(-1,seed:0.8,lap:12,safari:true))
    precondition(pixels(-1,lap:3,safari:true) == pixels(-1,lap:3))
    precondition(pixels(3,safari:true) == pixels(3))
    let prior=pixels(nil)
    var images=Set<Data>()
    for i in 0..<6 {
        // Holding all parameters fixed isolates changes of spatial structure.
        let frame=pixels(i)
        precondition(frame != prior && frame != pixels(i,time:6))
        precondition(frame != pixels(i,seed:0.7))
        images.insert(frame)
        precondition(pixels(i,next:716,age:1) == pixels(i+1,id:716))
    }
    precondition(images.count == 6)
    precondition(pixels(1023,next:-1,age:0.9) == pixels(1023,next:-1,age:0))
    precondition(pixels(nil) == prior)
}
`);
    const bin=join(dir,'render');
    const build=spawnSync('swiftc',[join(root,'Sources/WandCosmos.swift'),code,'-o',bin],{encoding:'utf8',timeout:90000});
    assert.equal(build.status,0,build.error?.message||build.stderr);
    const replay=spawnSync(bin,[join(root,'SpellArt')],{encoding:'utf8',timeout:90000});
    if(replay.status===77){ t.skip('No Metal device');return; }
    assert.equal(replay.status,0,replay.error?.message||replay.stderr);
  } finally {rmSync(dir,{recursive:true,force:true});}
});
