import {build as esbuild} from 'esbuild';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
const require = createRequire(import.meta.url);

// Browser fixtures load the same raw assets and worker URLs as Vite.
export function build(options) {
  return esbuild({...options, loader: {'.css': 'empty', ...options.loader}, plugins: [{name: 'vite-test-assets', setup(builder) {
    builder.onResolve({filter: /\?raw$/}, args => ({path: require.resolve(args.path.slice(0, -4)), namespace: 'raw'}));
    builder.onLoad({filter: /.*/, namespace: 'raw'}, async args => ({contents: await readFile(args.path, 'utf8'), loader: 'text'}));
    builder.onResolve({filter: /\?worker&url$/}, args => ({path: args.path, namespace: 'worker-url'}));
    builder.onLoad({filter: /.*/, namespace: 'worker-url'}, () => ({contents: 'export default "/worker.js"'}));
    builder.onResolve({filter: /\?url$/}, args => ({path: require.resolve(args.path.slice(0, -4)), namespace: 'asset-url'}));
    builder.onLoad({filter: /.*/, namespace: 'asset-url'}, async args => ({contents: await readFile(args.path), loader: 'dataurl'}));
  }}, ...(options.plugins || [])]});
}
