import test from 'node:test';
import assert from 'node:assert/strict';
import { classifySwipe, calculateCardTilt } from '../portal-motion.js';

test('Motion: a deliberate horizontal swipe navigates in the correct direction', () => {
  assert.equal(classifySwipe(-80, 12, 300), 'next');
  assert.equal(classifySwipe(80, -12, 300), 'previous');
});
test('Motion: taps, vertical scrolling, diagonal drags and slow gestures do not navigate', () => {
  for (const args of [[10,2,100],[15,90,300],[70,65,300],[80,0,1800],[NaN,0,100]]) {
    assert.equal(classifySwipe(args[0],args[1],args[2]),null);
  }
});
test('Motion: depth is centered, bounded and neutral for an empty rectangle', () => {
  const r={left:10,top:20,width:200,height:100};
  const center=calculateCardTilt(110,70,r);
  assert.equal(Math.abs(center.x),0);
  assert.equal(center.y,0);
  assert.deepEqual(calculateCardTilt(1000,-1000,r),{x:2.5,y:3.5});
  assert.deepEqual(calculateCardTilt(-1000,1000,r),{x:-2.5,y:-3.5});
  assert.deepEqual(calculateCardTilt(1,1,{...r,width:0}),{x:0,y:0});
});
