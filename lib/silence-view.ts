import type { GroupSilence, SilencePayload } from './silence-source';

export function selectSilenceGroups(groups: GroupSilence[], category: string, query: string, sort: string): GroupSilence[] {
  const needle = query.trim().toLocaleLowerCase();
  const silent = (g: GroupSilence) => g.silent_30d_count + g.never_count;
  return groups.filter(g => (category === 'all' || (category === 'unclassified' ? g.category_ids.length === 0 : g.category_ids.includes(Number(category))))
    && (!needle || `${g.group_name} ${g.chatroom_id}`.toLocaleLowerCase().includes(needle))).sort((a,b) => {
      if (sort === 'name') return a.group_name.localeCompare(b.group_name, 'zh-CN');
      if (sort === 'ratio') return silent(b) / Math.max(1,b.total_members) - silent(a) / Math.max(1,a.total_members) || silent(b)-silent(a);
      return silent(b)-silent(a);
    });
}

export function summarizeSilenceGroups(groups: GroupSilence[]): SilencePayload['summary'] {
  return {
    total_groups: groups.length,
    total_members: groups.reduce((n,g) => n+g.total_members,0),
    total_active: groups.reduce((n,g) => n+g.active_count,0),
    total_occasional: groups.reduce((n,g) => n+g.occasional_count,0),
    total_silent: groups.reduce((n,g) => n+g.silent_30d_count,0),
    total_never: groups.reduce((n,g) => n+g.never_count,0),
  };
}
