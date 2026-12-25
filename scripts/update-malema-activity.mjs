import fs from 'node:fs';
import { refreshFromX } from './malema-posts.mjs';

const file=new URL('../index.html',import.meta.url);
const current=fs.readFileSync(file,'utf8');
const token=process.env.MALEMA_X_BEARER_TOKEN;
if(!token) {
  console.log('X API unavailable. Retaining the verified news previews.');
} else {
  try {
    const updated=await refreshFromX(current,{token});
    if(updated!==current)fs.writeFileSync(file,updated);
    console.log(updated===current?'No new activity.':'Updated X card.');
  } catch {
    console.error('X timeline could not be verified. Keeping the saved card.');
    process.exitCode=1;
  }
}
