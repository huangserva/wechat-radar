import { loadRadarWorker } from '@/lib/workbench-source';
import { NextRequest,NextResponse } from 'next/server';
import { radarAnalysisStatus,radarFindings } from '@/lib/radar-analysis-source';
export const dynamic='force-dynamic';
export async function GET(req:NextRequest) {
  const params=req.nextUrl.searchParams;const kind=params.get('kind')||'',offset=Number(params.get('offset')||0);
  if((kind&&!['topics','knowledge','profile'].includes(kind))||!Number.isSafeInteger(offset)||offset<0||offset>100000)return NextResponse.json({ok:false,error:'筛选范围无效'},{status:400});
  return NextResponse.json({ok:true,...radarAnalysisStatus(),worker:await loadRadarWorker(),findings:radarFindings(kind,offset)});
}
