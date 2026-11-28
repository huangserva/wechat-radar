import { radarAnalysisStatus } from '@/lib/radar-analysis-source';
import { NextRequest, NextResponse } from 'next/server';
import { loadWorkbenchKnowledge, loadWorkbenchEvents, loadWorkbenchReview, loadWorkbenchSourceStatus } from '@/lib/workbench-products';
import { assistantDbAvailable, assistantDbInventory } from '@/lib/assistant-source';
import { loadOwnerProfile } from '@/lib/profile-source';

export const dynamic = 'force-dynamic';
export async function GET(req: NextRequest, context: { params: Promise<{product:string}> }) {
  const {product}=await context.params;
  const p=new URL(req.url).searchParams;
  try {
    if(product==='sources') {
      const shared=await loadWorkbenchSourceStatus();
      const profile=loadOwnerProfile();
      return NextResponse.json({ok:true,...shared,analysis:radarAnalysisStatus(),legacy:{available:assistantDbAvailable(),inventory:assistantDbInventory()},profile:{available:profile.available,conclusions:profile.available?profile.total_conclusions:null}});
    }
    const result=product==='knowledge'?await loadWorkbenchKnowledge(p):product==='events'?await loadWorkbenchEvents(p):product==='reviews'?await loadWorkbenchReview(p):null;
    if (!result) return NextResponse.json({ok:false,error:'未知数据产品'},{status:404});
    return NextResponse.json({ok:true,...result});
  } catch (e) {
    return NextResponse.json({ok:false,error:e instanceof Error?e.message:'读取失败'},{status:400});
  }
}
