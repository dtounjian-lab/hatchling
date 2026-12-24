// Extra command for the glTF Transform CLI (pass with --config): meshopt compression WITHOUT touching positions.
//
// The stock `meshopt` and `optimize` commands quantize POSITION, which puts a scale and an offset on every node.
// The reef kit promises nodes at the origin with identity transforms (the game lifts geometries straight into
// instanced meshes), so positions stay 32 bit floats here and only the buffer encoding changes. Lossless.
//
//   npx --yes @gltf-transform/cli meshoptfloat in.glb out.glb --config tools/blender/reefkit_lib/gltf_transform.config.mjs
//
// Tested with @gltf-transform/cli 4.5.1.
export default {
  onProgramReady: ({ program, io, Session }) => {
    program
      .command('meshoptfloat', 'Meshopt buffer compression that leaves vertex attribute types as they are')
      .argument('<input>', 'Path to read glTF 2.0 (.glb, .gltf) model')
      .argument('<output>', 'Path to write output')
      .action(({ args, logger }) =>
        Session.create(io, logger, args.input, args.output).transform((doc) => {
          const Ext = [...io._extensions].find((e) => e.EXTENSION_NAME === 'EXT_meshopt_compression');
          if (!Ext) throw new Error('EXT_meshopt_compression is not registered in this CLI build');
          doc.createExtension(Ext).setRequired(true).setEncoderOptions({ method: 'quantize' });
          // normals, UVs and colors are normalized integers by now: declare it (the per-attribute quantize passes drop the flag)
          const Quant = [...io._extensions].find((e) => e.EXTENSION_NAME === 'KHR_mesh_quantization');
          if (Quant) doc.createExtension(Quant).setRequired(true);
        })
      );
  },
};
