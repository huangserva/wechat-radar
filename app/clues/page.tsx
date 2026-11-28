import Sidebar from '@/components/Sidebar';
import WorkbenchClues from '@/components/WorkbenchClues';

export default function CluesPage() {
  return <div className="flex h-screen bg-[var(--bg)]"><Sidebar />
    <main className="min-w-0 flex-1 overflow-y-auto p-5"><header className="mb-5">
      <div className="report-kicker">Shared WeChat Results</div><h1 className="mt-1 text-xl font-semibold">线索中心</h1>
      <p className="mt-2 text-sm text-[var(--text-3)]">微信雷达与内容工作台共用微信线索，更新后可在这里刷新查看。</p>
    </header><WorkbenchClues /></main></div>;
}
