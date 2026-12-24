// Compress a sea-life GLB for the game: meshopt + WebP, without touching node transforms.
//   npx --yes -p @gltf-transform/cli@4.5.1 node tools/blender/sealife_lib/compress.cjs in.glb out.glb [textureSize]
// Why not `gltf-transform optimize`: it quantizes POSITION, which bakes a scale and offset into every node, and it
// may join or instance meshes. The fish are drawn as instanced schools straight from mesh.geometry and bent in the
// vertex shader in meters, so here POSITION stays float32 (identity nodes, real units), meshes are never merged,
// and COLOR_0 (the wave / flutter / eye weights) is kept.
const fs = require('fs');
const path = require('path');
const { createRequire } = require('module');

function cliRequire() {
  // npx puts the CLI's .bin first on PATH: borrow the CLI's own dependencies (core, functions, meshoptimizer, sharp)
  for (const dir of (process.env.PATH || '').split(path.delimiter)) {
    const bin = path.join(dir, 'gltf-transform');
    if (fs.existsSync(bin)) return createRequire(fs.realpathSync(bin));
  }
  throw new Error('gltf-transform is not on PATH. Run through: npx --yes -p @gltf-transform/cli node compress.cjs ...');
}

(async () => {
  const [src, dst, sizeArg, check] = process.argv.slice(2);
  const req = cliRequire();
  const { NodeIO } = req('@gltf-transform/core');
  const { ALL_EXTENSIONS, EXTMeshoptCompression } = req('@gltf-transform/extensions');
  const { reorder, quantize, textureCompress } = req('@gltf-transform/functions');
  const { MeshoptEncoder, MeshoptDecoder } = req('meshoptimizer');
  const sharp = req('sharp');
  await MeshoptEncoder.ready;
  await MeshoptDecoder.ready;
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS)
    .registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder });

  if (src !== '--check') {
    const size = parseInt(sizeArg || '2048', 10);
    const doc = await io.read(src);
    await doc.transform(
      reorder({ encoder: MeshoptEncoder, target: 'size' }),
      quantize({ pattern: /^(NORMAL|TEXCOORD_\d+|COLOR_\d+)$/, quantizeNormal: 10, quantizeTexcoord: 14, quantizeColor: 8 }),
      textureCompress({ encoder: sharp, targetFormat: 'webp', resize: [size, size], quality: 90, slots: /^(baseColor|occlusion|metallicRoughness)Texture$/ }),
      textureCompress({ encoder: sharp, targetFormat: 'webp', resize: [size, size], quality: 94, slots: /^normalTexture$/ }),
    );
    doc.createExtension(EXTMeshoptCompression).setRequired(true)
      .setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.QUANTIZE });
    await io.write(dst, doc);
  }

  // read the result back and verify what the game relies on
  const out = await io.read(src === '--check' ? dst : dst);
  const root = out.getRoot();
  let ok = true;
  const rows = [];
  for (const node of root.listNodes()) {
    const mesh = node.getMesh();
    if (!mesh) continue;
    const t = node.getTranslation(), r = node.getRotation(), s = node.getScale();
    const ident = t.every((v) => Math.abs(v) < 1e-9) && s.every((v) => Math.abs(v - 1) < 1e-9) && Math.abs(r[3] - 1) < 1e-9;
    let tris = 0, verts = 0, hasCol = true, posFloat = true;
    for (const prim of mesh.listPrimitives()) {
      tris += prim.getIndices().getCount() / 3;
      verts += prim.getAttribute('POSITION').getCount();
      hasCol = hasCol && !!prim.getAttribute('COLOR_0');
      posFloat = posFloat && prim.getAttribute('POSITION').getComponentType() === 5126;
    }
    if (!ident || !hasCol || !posFloat) ok = false;
    rows.push(`${node.getName().padEnd(28)} tris ${String(tris).padStart(5)}  verts ${String(verts).padStart(5)}  COLOR_0 ${hasCol ? 'yes' : 'NO'}  float pos ${posFloat ? 'yes' : 'NO'}  identity ${ident ? 'yes' : 'NO'}`);
  }
  console.log(rows.join('\n'));
  const tex = root.listTextures().map((x) => `${x.getName() || x.getURI()} ${x.getMimeType()} ${x.getSize().join('x')} ${(x.getImage().byteLength / 1024).toFixed(0)}KB`);
  console.log(tex.join('\n'));
  console.log(`${path.basename(dst)}: ${(fs.statSync(dst).size / 1024).toFixed(0)} KB, ${rows.length} meshes, ${ok ? 'OK' : 'CHECK FAILED'}`);
  if (!ok) process.exit(2);
})().catch((e) => { console.error(e); process.exit(1); });
