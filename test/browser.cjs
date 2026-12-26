// Optional browser verification. Run from the root after installing Playwright and axe-core.
// The sole URL accepted here is the local test server. No user profile or credentials.
const {chromium}=require('playwright');
const launch = () => chromium.launch({headless:true, args:['--mute-audio']});
const assert=require('node:assert/strict'),path=require('node:path');
const {pathToFileURL}=require('node:url');
(async()=>{
const b=await launch();
try{
const page=await b.newPage({viewport:{width:1280,height:820}});
page.setDefaultTimeout(4000);
const errors=[],checks=[],axe=[];
page.on('pageerror',e=>{errors.push(e.message);console.log(e.message)});
page.on('request',r=>{if(!/^(file:|data:|http:\/\/127\.0\.0\.1)/.test(r.url())) errors.push('unexpected network request')});
const $=s=>page.locator(s).first(), click=s=>$(s).click(), txt=s=>$(s).innerText(), ex=s=>click('[data-example="'+s+'"]'), trial=s=>click('[data-try="'+s+'"]');
const test=async (name,selector,regex)=>{assert.match(await txt(selector),regex);checks.push(name)};
async function audit(name){
const result=await page.evaluate(async()=> (await axe.run()).violations.map(v=>[v.id,v.nodes.map(n=>n.target)]));
axe.push({name,violations:result}); 
}
if(process.argv[2]) assert.equal(process.argv[2], 'http://127.0.0.1:8137/');
await page.goto(process.argv[2] || pathToFileURL(path.resolve('demo.html')).href);
await page.waitForSelector('#compare button');await page.evaluate(()=>document.fonts.ready);

await page.addScriptTag({path:require.resolve('axe-core')});
await test('spare but blocked','#verdict',/48¾/);await audit('first');
await trial('swap:2:66');await test('C takes roof','#proof-rows tr:nth-child(3)',/roof/);await audit('swap');
await $('#len-0').fill('24 1/8');assert.equal(await txt('#shorter'),'');checks.push('edit clears old proof');
await click('#back-btn');assert.equal(await $('#len-0').inputValue(),'24');
await ex('ex3');await test('eight boards','#compare',/17⅜[\s\S]*21½/);await audit('eight');
await trial('add:8:139');await test('machine proof','#shorter',/17¼.*no layout/);
await $('#box-count').selectOption('4');assert.equal(await page.locator('[data-try^="add"]').count(),0);
await trial('swap:8:546');await $('#box-count').selectOption('3');
for(const tag of ['proposed','simulated','not set','example']){await $('#tag-8').selectOption(tag);assert.doesNotMatch(await txt('#verdict'),/no new board/i);checks.push('nested swap '+tag)}
await click('#back-btn');assert.equal(await $('#box-count').inputValue(),'3');assert.equal(await page.locator('#boards tr').count(),8);checks.push('restore full job');
await ex('source');await test('six cuts','#proof-rows',/18½/);await ex('six');await test('six leftovers','#verdict',/Fits/);await audit('derived');
await ex('five');await test('one now','#yield',/1 whole box/);await click('#yield button');await test('plan smaller batch','#verdict',/Fits/);await ex('five');await test('five leftovers','#compare',/16⅝/);await trial('add:5:133');
await click('#log-copy');assert.match(await $('#log-out').inputValue(),/proposed.*not yet/);await $('#log-plan').fill('example');assert.equal(await $('#log-out').inputValue(),'');checks.push('trial log and invalidation');
await ex('clear');await $('#len-0').fill('8.25');await $('#len-1').fill('8 1/4');await test('duplicate warning','#duplicates',/2 × 8¼/);
await $('#len-1').fill('1/16');assert.equal(await $('#log-copy').isDisabled(),true);await audit('invalid input');
await ex('source');await $('#tag-0').selectOption('measured');await test('user confirmation','#verdict',/No new board/);await $('#len-0').fill('71');assert.equal(await $('#tag-0').inputValue(),'not set');checks.push('length edit invalidates measurement');
await page.setViewportSize({width:375,height:812});
for(const id of ['ex1','ex3','five','six']){await ex(id);assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),375);checks.push('mobile '+id)}
assert.deepEqual(errors,[]);
const result={browser:b.version(),delivery:process.argv[2]?'http':'offline',checks,axe,errors};
console.log(JSON.stringify(result,null,2));
assert.ok(axe.every(x=>!x.violations.length));
}finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
