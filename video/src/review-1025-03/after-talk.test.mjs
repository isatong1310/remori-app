import { URL } from 'node:url';
import test from 'node:test';
import assert from 'node:assert/strict';
import { namespace } from './loader.mjs';
const schema = await namespace(new URL('../schema.ts', import.meta.url));
test('山場の直前の演出を外し、山場はquickでも短くしない（尺と描画は同じ並び）', () => {
  const photo={kind:'photo',src:'photo.jpg',caption:'急がなくてよかった',durationSec:null,said:true};
  const props={scenes:[{...photo,pace:'slow',light:'warm'},{...photo,color:'ao',word:'急がなくて',wordStyle:'big',remoriLine:'「急がなくて」、いいね',pace:'quick'},{...photo,peak:true,pace:'quick'}],quote:'',insightSentence:'',keepQuote:''};
  const scenes=schema.selectedScenes(props.scenes);
  assert.equal(scenes[0].light,'warm');
  for(const key of ['color','word','wordStyle','remoriLine','pace'])assert.equal(scenes[1][key],null);
  assert.equal(scenes[2].pace,null);
  assert.ok(schema.sceneSeconds(scenes[2])>=5.2);
  assert.equal(schema.segmentFrames(props)[3],Math.round(schema.sceneSeconds(scenes[2])*30));
  assert.equal(props.scenes[1].color,'ao','入力の構成は書き換えない');
});
