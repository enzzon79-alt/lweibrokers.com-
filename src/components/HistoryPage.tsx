import React, { useMemo, useState } from 'react';
import { Search, ShieldCheck } from 'lucide-react';
import type { ActivityType, AppRoute, UserAccountPublic } from '../types/invest.ts';
import { formatDisplayDate, formatKz } from '../utils/format.ts';

interface HistoryPageProps {
  user: UserAccountPublic;
  onNavigate?: (route: AppRoute) => void;
}

type FilterType = 'ALL' | ActivityType;

export const HistoryPage: React.FC<HistoryPageProps> = ({ user, onNavigate }) => {
  const [filter, setFilter] = useState<FilterType>('ALL');
  const [search, setSearch] = useState('');

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return user.history.filter((item) => {
      if (filter !== 'ALL' && item.type !== filter) return false;
      if (!q) return true;
      return (
        item.typeLabel.toLowerCase().includes(q) ||
        item.vipLabel.toLowerCase().includes(q) ||
        item.details.toLowerCase().includes(q) ||
        item.date.includes(q)
      );
    });
  }, [user.history, filter, search]);

  const filterTabs: Array<{ id: FilterType; label: string }> = [
    { id: 'ALL', label: 'Tudo' },
    { id: 'RECARGA', label: 'Depósitos' },
    { id: 'LEVANTAMENTO', label: 'Saques' },
    { id: 'CREDITO_DIARIO', label: 'Créditos' },
    { id: 'TAREFA_CLIQUE', label: 'Tarefas' },
    { id: 'ATIVACAO_VIP', label: 'Ativações' },
    { id: 'BONUS_CONVITE', label: 'Convites (10%)' },
    { id: 'AJUSTE_ADMIN', label: 'Ajustes' },
  ];

  const summaryTotals = useMemo(() => {
    let rechargedKz = 0;
    let creditedKz = 0;
    let withdrawnKz = 0;
    for (const item of user.history) {
      if (item.type === 'RECARGA' && (item.status === 'CREDITADO' || item.status === 'CONCLUÍDO')) {
        rechargedKz += item.amountKz;
      } else if (
        (item.type === 'CREDITO_DIARIO' || item.type === 'BONUS_CONVITE') &&
        item.status !== 'ANULADO' &&
        item.status !== 'REJEITADO'
      ) {
        creditedKz += item.amountKz;
      } else if (
        item.type === 'LEVANTAMENTO' &&
        item.status !== 'REJEITADO' &&
        item.status !== 'ANULADO'
      ) {
        withdrawnKz += item.amountKz;
      }
    }
    return {
      totalCount: user.history.length,
      rechargedKz,
      creditedKz,
      withdrawnKz,
    };
  }, [user.history]);

  return (
    <div className="space-y-6">
      <div className="border-b border-[#E2DACB] pb-5 flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-semibold text-[#8C7A52] uppercase tracking-wider mb-1">
            Registo de Movimentos
          </p>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#1C2127]">
            Histórico
          </h1>
          <p className="text-sm text-[#6E6A61] mt-1">
            Extrato cronológico de recargas, levantamentos, ativações VIP e créditos diários da conta.
          </p>
        </div>

        {onNavigate && (
          <button
            type="button"
            onClick={() => onNavigate('admin')}
            className="h-10 px-4 rounded-xl border border-[#C9BC9C] bg-white text-[#8C7A52] hover:bg-[#FAF7F0] text-xs font-semibold inline-flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <ShieldCheck className="w-4 h-4" />
            <span>Estatísticas Gerais</span>
          </button>
        )}
      </div>

      {/* Contextual Summary Matching Histórico */}
      <section className="bg-white border border-[#E2DACB] rounded-2xl grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-[#EFE8D8] shadow-[0_2px_10px_rgba(28,33,39,0.03)]">
        <div className="p-4 sm:p-5 space-y-1">
          <span className="text-xs text-[#6E6A61] block">Registos Totais</span>
          <span className="font-mono tabular-nums text-lg font-bold text-[#1C2127]">
            {summaryTotals.totalCount}
          </span>
        </div>
        <div className="p-4 sm:p-5 space-y-1">
          <span className="text-xs text-[#6E6A61] block">Total Recarregado</span>
          <span className="font-mono tabular-nums text-lg font-bold text-[#8C7A52]">
            {formatKz(summaryTotals.rechargedKz)}
          </span>
        </div>
        <div className="p-4 sm:p-5 space-y-1">
          <span className="text-xs text-[#6E6A61] block">Créditos e Bónus</span>
          <span className="font-mono tabular-nums text-lg font-bold text-emerald-700">
            {formatKz(summaryTotals.creditedKz)}
          </span>
        </div>
        <div className="p-4 sm:p-5 space-y-1">
          <span className="text-xs text-[#6E6A61] block">Total Levantado</span>
          <span className="font-mono tabular-nums text-lg font-bold text-[#1C2127]">
            {formatKz(summaryTotals.withdrawnKz)}
          </span>
        </div>
      </section>

      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-1 p-1 bg-white border border-[#E2DACB] rounded-xl w-fit">
          {filterTabs.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setFilter(t.id)}
              className={`px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
                filter === t.id
                  ? 'bg-[#B5A57D] text-white'
                  : 'text-[#6E6A61] hover:text-[#1C2127]'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="relative w-full md:w-72">
          <Search className="w-4 h-4 text-[#8E8A82] absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Pesquisar..."
            className="w-full h-10 pl-10 pr-4 bg-white border border-[#E2DACB] rounded-xl text-xs sm:text-sm text-[#1C2127] placeholder:text-[#8E8A82] focus:outline-none focus:border-[#B5A379]"
          />
        </div>
      </div>

      <div className="bg-white border border-[#E2DACB] rounded-2xl overflow-hidden shadow-[0_2px_10px_rgba(28,33,39,0.03)]">
        {filtered.length === 0 ? (
          <div className="p-10 text-center text-sm text-[#6E6A61]">
            Nenhum registo encontrado.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-[#E2DACB] text-xs text-[#6E6A61] bg-[#FAF7F0]">
                <tr>
                  <th className="py-3.5 px-4 font-medium">Data</th>
                  <th className="py-3.5 px-4 font-medium">Hora</th>
                  <th className="py-3.5 px-4 font-medium">Operação</th>
                  <th className="py-3.5 px-4 font-medium">Referência</th>
                  <th className="py-3.5 px-4 font-medium text-right">Valor</th>
                  <th className="py-3.5 px-4 font-medium text-right">Estado</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EFE8D8]">
                {filtered.map((item) => {
                  const isInflow =
                    item.status !== 'REJEITADO' &&
                    item.status !== 'ANULADO' &&
                    item.status !== 'PENDENTE' &&
                    (item.type === 'CREDITO_DIARIO' ||
                      item.type === 'RECARGA' ||
                      item.type === 'BONUS_CONVITE' ||
                      (item.type === 'AJUSTE_ADMIN' && item.status === 'CREDITADO'));
                  const isOutflow =
                    item.status !== 'REJEITADO' &&
                    item.status !== 'ANULADO' &&
                    (item.type === 'LEVANTAMENTO' ||
                      item.type === 'ATIVACAO_VIP' ||
                      (item.type === 'AJUSTE_ADMIN' && item.status === 'CONCLUÍDO'));
                  return (
                    <tr key={item.id} className="hover:bg-[#FAF7F0]/60">
                      <td className="py-3.5 px-4 font-mono tabular-nums text-xs text-[#1C2127] whitespace-nowrap">
                        {formatDisplayDate(item.date)}
                      </td>
                      <td className="py-3.5 px-4 font-mono tabular-nums text-xs text-[#6E6A61] whitespace-nowrap">
                        {item.time}
                      </td>
                      <td className="py-3.5 px-4">
                        <p className="text-[#1C2127] font-medium text-xs sm:text-sm">
                          {item.typeLabel}
                        </p>
                        <p className="text-xs text-[#6E6A61] mt-0.5">{item.details}</p>
                      </td>
                      <td className="py-3.5 px-4 text-xs sm:text-sm text-[#5A564E] whitespace-nowrap">
                        {item.vipLabel}
                      </td>
                      <td
                        className={`py-3.5 px-4 font-mono tabular-nums text-right font-semibold whitespace-nowrap ${
                          item.status === 'REJEITADO' || item.status === 'ANULADO'
                            ? 'text-[#991B1B]'
                            : item.status === 'PENDENTE'
                              ? 'text-amber-700'
                              : isInflow
                                ? 'text-emerald-700'
                                : 'text-[#1C2127]'
                        }`}
                      >
                        {isInflow ? '+' : isOutflow ? '-' : ''}
                        {formatKz(item.amountKz)}
                      </td>
                      <td
                        className={`py-3.5 px-4 text-right font-mono text-xs font-semibold whitespace-nowrap ${
                          item.status === 'CREDITADO'
                            ? 'text-emerald-700'
                            : item.status === 'PENDENTE'
                              ? 'text-amber-700'
                              : item.status === 'REJEITADO' || item.status === 'ANULADO'
                                ? 'text-[#991B1B]'
                                : item.status === 'CONCLUÍDO'
                                  ? 'text-[#8C7A52]'
                                  : 'text-[#5A564E]'
                        }`}
                      >
                        {item.status}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
