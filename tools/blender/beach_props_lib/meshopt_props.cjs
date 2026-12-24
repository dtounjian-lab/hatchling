// Meshopt compression for the prop kit, keeping POSITION as float32 so that every node stays at the origin
// with an identity transform (the stock `gltf-transform meshopt` quantises positions and moves the
// de-quantisation transform onto the nodes, which breaks `new InstancedMesh(mesh.geometry, ...)`).
//
// Run by beach_props_lib/export.py with NODE_PATH pointing at the node_modules of the npx-installed
// @gltf-transform/cli:   node meshopt_props.cjs in.glb out.glb
const { NodeIO, VertexLayout } = require('@gltf-transform/core');
const { ALL_EXTENSIONS, EXTMeshoptCompression, KHRMeshQuantization } = require('@gltf-transform/extensions');
const { reorder, quantize, prune, dedup } = require('@gltf-transform/functions');
const { MeshoptEncoder, MeshoptDecoder } = require('meshoptimizer');

async function main() {
  const [input, output] = process.argv.slice(2);
  await MeshoptEncoder.ready;
  await MeshoptDecoder.ready;
  const io = new NodeIO()
    .registerExtensions(ALL_EXTENSIONS)
    .registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder })
    .setVertexLayout(VertexLayout.SEPARATE);
  const doc = await io.read(input);
  await doc.transform(
    reorder({ encoder: MeshoptEncoder, target: 'size' }),
    quantize({
      pattern: /^(NORMAL|TEXCOORD_0|COLOR_0)$/,
      quantizeNormal: 10,
      quantizeTexcoord: 14,
      quantizeColor: 8,
    }),
  );
  doc.createExtension(KHRMeshQuantization).setRequired(true); // normals and UVs are normalised integers
  doc.createExtension(EXTMeshoptCompression)
    .setRequired(true)
    .setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.QUANTIZE });
  await io.write(output, doc);
  const root = doc.getRoot();
  let tris = 0;
  for (const mesh of root.listMeshes()) {
    for (const prim of mesh.listPrimitives()) {
      const idx = prim.getIndices();
      tris += (idx ? idx.getCount() : prim.getAttribute('POSITION').getCount()) / 3;
    }
  }
  console.log(`meshopt_props: ${root.listNodes().length} nodes, ${root.listMeshes().length} meshes, ${tris} triangles`);
  for (const node of root.listNodes()) {
    const t = node.getTranslation(), s = node.getScale();
    if (Math.abs(t[0]) + Math.abs(t[1]) + Math.abs(t[2]) > 1e-9 || Math.abs(s[0] - 1) > 1e-9) {
      console.log('WARNING: node not at identity:', node.getName(), t, s);
    }
  }
}

main().catch((e) => { console.error(e); process.exit(1); });
