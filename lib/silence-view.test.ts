import assert from 'node:assert/strict';
import { test } from 'node:test';
import { selectSilenceGroups, summarizeSilenceGroups } from './silence-view';
import type { GroupSilence } from './silence-source';

const group = (id:string, categories:number[], active:number, occasional:number, silent:number, never:number):GroupSilence => ({chatroom_id:id,group_name:id,total_members:active+occasional+silent+never,category_ids:categories,active_count:active,occasional_count:occasional,silent_30d_count:silent,never_count:never,top_silent:[]});
const groups = [group('商业和技术群',[1,2],2,5,1,4),group('未归类群',[],1,3,0,1),group('技术群',[2],4,2,3,0)];

test('multi-category group is counted once in all groups; unclassified and search preserve category scope', () => {
  assert.equal(selectSilenceGroups(groups,'all','','count').length,3);
  assert.equal(selectSilenceGroups(groups,'2','','count').length,2);
  assert.deepEqual(selectSilenceGroups(groups,'unclassified','','count').map(g=>g.chatroom_id),['未归类群']);
  assert.equal(selectSilenceGroups(groups,'1','技术群','count').length,1);
  assert.equal(selectSilenceGroups(groups,'1','未归类','count').length,0);
  assert.equal(groups[0].chatroom_id,'商业和技术群');
});

test('selected category totals separate seven-day active from occasional members and sort by rate', () => {
  const filtered=selectSilenceGroups(groups,'2','','count');
  assert.deepEqual(summarizeSilenceGroups(filtered),{total_groups:2,total_members:21,total_active:6,total_occasional:7,total_silent:4,total_never:4});
  const ranked=selectSilenceGroups([group('人数多',[1],99,0,1,0),group('比例高',[1],1,0,2,0)],'1','','ratio');
  assert.equal(ranked[0].chatroom_id,'比例高');
});
