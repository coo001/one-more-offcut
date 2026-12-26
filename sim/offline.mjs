// Build a self-contained file for a browser with no local HTTP server.
import {readFileSync,writeFileSync} from 'node:fs';
const read = path => readFileSync(path,'utf8');
const css = read('app/style.css').replace(/url\(\.\/(.+?\.woff2)\)/g, (_,file) =>
  'url(data:font/woff2;base64,'+readFileSync('app/'+file).toString('base64')+')');
const wrap = (path, exports) => {
  const body = read(path).replace(/^import .*;$/gm,'').replace(/^export /gm,'');
  return '(()=>{\n'+body+'\nreturn {'+exports+'};})()';
};
const vendor = read('app/vendor/rough.esm.js').replace(/export\{(\w+) as default\};/,'return $1;');
const licenses = ['LICENSE','app/vendor/LICENSE-roughjs','app/vendor/LICENSE-atkinson-hyperlegible'].map(read).join('\n');
const packer = [...read('src/packer.js').matchAll(/^export (?:function|const) (\w+)/gm)].map(m=>m[1]).join(',');
const model = [...read('app/model.js').matchAll(/^export (?:function|const) (\w+)/gm)].map(m=>m[1]).join(',');
const code = [
  '/*'+licenses+'*/',
  'const rough = (()=>{'+vendor+'})();',
  'const {'+packer+'} = '+wrap('src/packer.js',packer)+';',
  'const {'+model+'} = '+wrap('app/model.js',model)+';',
  wrap('app/app.js','')+';'
].join('\n');
writeFileSync('demo.html',read('app/index.html')
  .replace('<link rel="stylesheet" href="./style.css">',()=>'<style>'+css+'</style>')
  .replace('<script type="module" src="./app.js"></script>',()=>'<script type="module">'+code+'</script>'));
