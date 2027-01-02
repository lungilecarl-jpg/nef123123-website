import {chromium} from 'playwright';
import assert from 'node:assert/strict';
const browser=await chromium.launch({headless:true});
try {
 for(const viewport of [{width:1280,height:900},{width:390,height:844}]){
 const page=await browser.newPage({viewport});
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 page.on('console',m=>{if(m.type()==='error'&&/content security policy/i.test(m.text()))errors.push(m.text())});
 await page.goto(process.env.TEST_URL||'http://127.0.0.1:4173/job-centre/');
 await page.locator('#grid article:visible').first().waitFor();
 assert.ok(await page.locator('#grid article:visible').count()>0);
 await page.locator('#fundView').click();
 await page.locator('#grid article[data-mode="funding"]:visible').first().waitFor();
 await page.locator('#jobsView').click();
 await page.locator('#grid article:visible').first().waitFor();
 await page.locator('#query').fill('zzzz-no-such-opportunity');
 await page.locator('#empty').waitFor();
 await page.locator('#reset').click();
 await page.locator('#grid article:visible').first().waitFor();
 assert.deepEqual(errors,[]);
 await page.close();
 }
}finally{await browser.close()}
