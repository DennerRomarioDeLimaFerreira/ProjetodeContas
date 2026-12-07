import React, { useState } from 'react';
import {
  CheckCircle2,
  Clock,
  CreditCard as CreditCardIcon,
  Edit2,
  Layers,
  Plus,
  Receipt,
  Repeat,
  Trash2,
  Users,
} from 'lucide-react';
import { Category, CreditCard, Member, Transaction } from '../types/finance';
import {
  formatCurrency,
  formatMonthLabel,
  parseExactNumber,
  SPLIT_TYPE_LABELS,
  calculateCardInvoiceBreakdowns,
} from '../utils/financeUtils';

interface CardsViewProps {
  selectedMonth: string;
  cards: CreditCard[];
  members: Member[];
  categories: Category[];
  monthTransactions: Transaction[];
  allTransactions: Transaction[];
  onAddCard: (card: CreditCard) => void;
  onUpdateCard: (card: CreditCard) => void;
  onDeleteCard: (cardId: string) => void;
  onPayCardInvoice: (cardId: string, month: string) => void;
  onOpenNewTransactionWithCard: (cardId: string) => void;
  onTogglePaid?: (txId: string) => void;
  onEditTransaction?: (tx: Transaction) => void;
  onDeleteTransaction?: (tx: Transaction, deleteGroup: boolean) => void;
  onOpenNewDirectExpense?: () => void;
}

export const CardsView: React.FC<CardsViewProps> = ({
  selectedMonth,
  cards,
  members,
  categories,
  monthTransactions,
  allTransactions,
  onAddCard,
  onUpdateCard,
  onDeleteCard,
  onPayCardInvoice,
  onOpenNewTransactionWithCard,
  onTogglePaid,
  onEditTransaction,
  onDeleteTransaction,
  onOpenNewDirectExpense,
}) => {
  const [activeSection, setActiveSection] = useState<'cards' | 'direct'>('cards');
  const [selectedCardId, setSelectedCardId] = useState<string | 'all'>('all');
  const [showNewCardModal, setShowNewCardModal] = useState(false);
  const [editingCardId, setEditingCardId] = useState<string | null>(null);

  // Form Novo / Editar Cartão
  const [cardName, setCardName] = useState('');
  const [cardBrand, setCardBrand] = useState('Nubank');
  const [cardLimit, setCardLimit] = useState('8000');
  const [closingDay, setClosingDay] = useState('5');
  const [dueDay, setDueDay] = useState('12');
  const [holderId, setHolderId] = useState(members[0]?.id || 'm1');
  const [cardColor, setCardColor] = useState('#820ad1');
  const [lastDigits, setLastDigits] = useState('');

  const openNewCardModal = () => {
    setEditingCardId(null);
    setCardName('');
    setCardBrand('Nubank');
    setCardLimit('8000');
    setClosingDay('5');
    setDueDay('12');
    setHolderId(members[0]?.id || 'm1');
    setCardColor('#820ad1');
    setLastDigits('');
    setShowNewCardModal(true);
  };

  const openEditCardModal = (card: CreditCard) => {
    setEditingCardId(card.id);
    setCardName(card.name);
    setCardBrand(card.brand || 'Nubank');
    setCardLimit(String(card.limit));
    setClosingDay(String(card.closingDay));
    setDueDay(String(card.dueDay));
    setHolderId(card.holderId || members[0]?.id || 'm1');
    setCardColor(card.color || '#820ad1');
    setLastDigits(card.lastDigits || '');
    setShowNewCardModal(true);
  };

  const memberMap = Object.fromEntries(members.map((m) => [m.id, m]));
  const categoryMap = Object.fromEntries(categories.map((c) => [c.id, c]));

  // Divisão de faturas por participante (o valor vai para o cartão)
  const cardBreakdowns = calculateCardInvoiceBreakdowns(
    monthTransactions,
    cards,
    members
  );
  const breakdownMap = Object.fromEntries(
    cardBreakdowns.map((b) => [b.card.id, b])
  );

  // Estatísticas por cartão
  const cardStats = cards.map((card) => {
    const invoiceTxs = monthTransactions.filter(
      (t) =>
        t.type === 'expense' &&
        t.paymentMethod === 'credit_card' &&
        t.cardId === card.id
    );
    const invoiceTotal = invoiceTxs.reduce((acc, t) => acc + t.amount, 0);
    const isInvoicePaid =
      invoiceTxs.length > 0 && invoiceTxs.every((t) => t.isPaid);

    // Limite total comprometido (todas as parcelas não pagas do mês atual em diante)
    const committedLimit = allTransactions
      .filter(
        (t) =>
          t.type === 'expense' &&
          t.paymentMethod === 'credit_card' &&
          t.cardId === card.id &&
          !t.isPaid &&
          t.competenceMonth >= selectedMonth
      )
      .reduce((acc, t) => acc + t.amount, 0);

    const availableLimit = Math.max(0, card.limit - committedLimit);
    const usagePct = card.limit > 0 ? (committedLimit / card.limit) * 100 : 0;

    return {
      card,
      invoiceTxs,
      invoiceTotal,
      isInvoicePaid,
      committedLimit,
      availableLimit,
      usagePct,
    };
  });

  const filteredInvoiceTxs = monthTransactions.filter(
    (t) =>
      t.type === 'expense' &&
      t.paymentMethod === 'credit_card' &&
      (selectedCardId === 'all' || t.cardId === selectedCardId)
  );

  const activeInstallments = filteredInvoiceTxs.filter(
    (t) => (t.installmentTotal || 1) > 1
  );

  const activeRecurring = filteredInvoiceTxs.filter(
    (t) => t.isRecurring && (t.installmentTotal || 1) === 1
  );

  const directTransactions = monthTransactions.filter(
    (t) => t.type === 'expense' && t.paymentMethod !== 'credit_card'
  );
  const totalDirectAmount = directTransactions.reduce(
    (acc, t) => acc + t.amount,
    0
  );
  const directPaidTxs = directTransactions.filter((t) => t.isPaid);
  const totalDirectPaid = directPaidTxs.reduce((acc, t) => acc + t.amount, 0);
  const directPendingTxs = directTransactions.filter((t) => !t.isPaid);
  const totalDirectPending = directPendingTxs.reduce(
    (acc, t) => acc + t.amount,
    0
  );

  const handleCreateCard = (e: React.FormEvent) => {
    e.preventDefault();
    if (!cardName.trim()) return;
    const savedCard: CreditCard = {
      id: editingCardId || `card-${Date.now()}`,
      name: cardName.trim(),
      brand: cardBrand,
      color: cardColor,
      limit: parseExactNumber(cardLimit) || 5000,
      closingDay: Math.min(31, Math.max(1, parseInt(closingDay, 10) || 5)),
      dueDay: Math.min(31, Math.max(1, parseInt(dueDay, 10) || 12)),
      holderId: holderId || members[0]?.id || 'm1',
      lastDigits: lastDigits.trim() || String(Math.floor(1000 + Math.random() * 9000)),
    };
    if (editingCardId) {
      onUpdateCard(savedCard);
    } else {
      onAddCard(savedCard);
    }
    setCardName('');
    setLastDigits('');
    setEditingCardId(null);
    setShowNewCardModal(false);
  };

  return (
    <div className="space-y-6">
      {/* Seletor de Visão: Cartões de Crédito vs Contas Fora do Cartão */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-1.5 bg-slate-900/90 border border-slate-800 rounded-2xl">
        <div className="flex items-center gap-1.5">
          <button
            onClick={() => setActiveSection('cards')}
            className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold transition ${
              activeSection === 'cards'
                ? 'bg-violet-600 text-white shadow-lg shadow-violet-600/25'
                : 'text-slate-400 hover:text-white hover:bg-slate-800/60'
            }`}
          >
            <CreditCardIcon className="w-4 h-4" />
            Cartões de Crédito ({cards.length})
          </button>
          <button
            onClick={() => setActiveSection('direct')}
            className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold transition ${
              activeSection === 'direct'
                ? 'bg-emerald-500 text-slate-950 shadow-lg shadow-emerald-500/25'
                : 'text-slate-400 hover:text-white hover:bg-slate-800/60'
            }`}
          >
            <Receipt className="w-4 h-4" />
            Contas Fora do Cartão & Boletos ({directTransactions.length})
          </button>
        </div>

        {activeSection === 'cards' ? (
          <button
            onClick={openNewCardModal}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-violet-600 hover:bg-violet-500 text-white text-xs font-semibold shadow-lg shadow-violet-600/20 transition self-end sm:self-auto"
          >
            <Plus className="w-4 h-4" />
            Novo Cartão
          </button>
        ) : (
          <button
            onClick={onOpenNewDirectExpense}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-bold shadow-lg shadow-emerald-500/20 transition self-end sm:self-auto"
          >
            <Plus className="w-4 h-4" />
            + Nova Conta / Boleto
          </button>
        )}
      </div>

      {/* SEÇÃO 1: CARTÕES DE CRÉDITO */}
      {activeSection === 'cards' && (
        <div className="space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h2 className="text-xl font-bold text-white flex items-center gap-2">
                <CreditCardIcon className="w-5 h-5 text-violet-400" />
                Cartões de Crédito, Faturas & Parcelamentos
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Controle o limite comprometido pelas parcelas futuras, dia de fechamento e faturas de{' '}
                <strong className="text-slate-200">{formatMonthLabel(selectedMonth)}</strong>
              </p>
            </div>
          </div>

      {/* Grid de Cartões Visuais */}
      {cardStats.length === 0 ? (
        <div className="bg-slate-900/90 border border-dashed border-slate-700 rounded-2xl p-8 text-center space-y-3">
          <CreditCardIcon className="w-8 h-8 text-violet-400 mx-auto" />
          <div>
            <h3 className="text-sm font-bold text-white">
              Nenhum cartão de crédito cadastrado ainda
            </h3>
            <p className="text-xs text-slate-400 mt-1">
              Cadastre seus cartões reais para controlar fechamento, vencimento, faturas e parcelas.
            </p>
          </div>
          <button
            onClick={openNewCardModal}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-violet-600 hover:bg-violet-500 text-white text-xs font-semibold transition"
          >
            <Plus className="w-4 h-4" />
            Cadastrar Meu Primeiro Cartão
          </button>
        </div>
      ) : (
      <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
        {cardStats.map(
          ({
            card,
            invoiceTotal,
            isInvoicePaid,
            committedLimit,
            availableLimit,
            usagePct,
            invoiceTxs,
          }) => {
            const isSelected = selectedCardId === card.id;
            const holder = memberMap[card.holderId];

            return (
              <div
                key={card.id}
                onClick={() =>
                  setSelectedCardId(isSelected ? 'all' : card.id)
                }
                className={`rounded-2xl p-5 cursor-pointer transition relative overflow-hidden border ${
                  isSelected
                    ? 'ring-2 ring-emerald-400 border-transparent bg-slate-900'
                    : 'border-slate-800 bg-slate-900/90 hover:border-slate-700'
                }`}
              >
                {/* Faixa de cor superior do cartão */}
                <div
                  className="absolute top-0 left-0 right-0 h-1.5"
                  style={{ backgroundColor: card.color }}
                />

                <div className="flex items-start justify-between mb-4">
                  <div>
                    <div className="flex items-center gap-2">
                      <span
                        className="w-3 h-3 rounded-full"
                        style={{ backgroundColor: card.color }}
                      />
                      <h3 className="font-bold text-white text-base">
                        {card.name}
                      </h3>
                    </div>
                    <p className="text-xs text-slate-400 mt-0.5">
                      Final {card.lastDigits || '****'} • Titular:{' '}
                      <span className="text-slate-200 font-medium">
                        {holder?.name.split(' ')[0] || 'Membro'}
                      </span>
                    </p>
                  </div>

                  <div className="flex items-center gap-1">
                    <span className="text-[11px] bg-slate-800 text-slate-300 px-2 py-0.5 rounded-md">
                      Fecha dia {card.closingDay} • Vence {card.dueDay}
                    </span>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        openEditCardModal(card);
                      }}
                      title="Alterar / Editar cartão"
                      className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition"
                    >
                      <Edit2 className="w-3.5 h-3.5" />
                    </button>
                    {cards.length > 0 && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onDeleteCard(card.id);
                        }}
                        title="Remover cartão"
                        className="p-1.5 rounded-lg text-slate-500 hover:text-rose-400 hover:bg-slate-800 transition"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>

                {/* Valor da Fatura do Mês */}
                <div className="bg-slate-950/80 border border-slate-800/80 rounded-xl p-3.5 mb-4">
                  <div className="flex items-center justify-between text-xs text-slate-400 mb-1">
                    <span>Fatura {formatMonthLabel(selectedMonth)}</span>
                    {invoiceTxs.length > 0 && (
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                          isInvoicePaid
                            ? 'bg-emerald-500/20 text-emerald-300'
                            : 'bg-amber-500/20 text-amber-300'
                        }`}
                      >
                        {isInvoicePaid ? 'Fatura Paga' : 'Aberta / Pendente'}
                      </span>
                    )}
                  </div>
                  <div className="text-2xl font-bold text-white">
                    {formatCurrency(invoiceTotal)}
                  </div>
                  <div className="flex items-center justify-between mt-2 pt-2 border-t border-slate-800/80">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onOpenNewTransactionWithCard(card.id);
                      }}
                      className="text-xs text-violet-400 hover:text-violet-300 font-medium"
                    >
                      + Lançar neste cartão
                    </button>
                    {invoiceTxs.length > 0 && !isInvoicePaid && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onPayCardInvoice(card.id, selectedMonth);
                        }}
                        className="text-xs bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-300 px-2.5 py-1 rounded-lg font-medium flex items-center gap-1 transition"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" /> Quitar fatura
                      </button>
                    )}
                  </div>
                </div>

                {/* Detalhamento da fatura por participante */}
                {breakdownMap[card.id] && breakdownMap[card.id].invoiceTotal > 0 && (
                  <div className="bg-slate-950/60 rounded-xl p-3 mb-4 border border-slate-800/80 space-y-2">
                    <div className="flex items-center justify-between text-[11px] font-medium text-slate-400">
                      <span className="flex items-center gap-1.5 text-slate-300">
                        <Users className="w-3.5 h-3.5 text-violet-400" />
                        Divisão da Fatura:
                      </span>
                      <span className="text-[10px] text-violet-400/90 font-medium">
                        Vai para o cartão
                      </span>
                    </div>
                    <div className="space-y-1.5">
                      {breakdownMap[card.id].memberShares
                        .filter((ms) => ms.totalShare > 0)
                        .map((ms) => (
                          <div
                            key={ms.memberId}
                            className="flex items-center justify-between text-xs bg-slate-900/80 px-2.5 py-1.5 rounded-lg border border-slate-800/60"
                          >
                            <div className="flex items-center gap-2">
                              <span
                                className="w-2.5 h-2.5 rounded-full flex-shrink-0"
                                style={{ backgroundColor: ms.avatarColor }}
                              />
                              <span className="text-slate-200 font-medium truncate max-w-[110px]">
                                {ms.memberName.split(' ')[0]}
                              </span>
                              {ms.isHolder && (
                                <span className="text-[9px] bg-slate-800 text-slate-400 px-1 py-0.5 rounded font-normal">
                                  Titular
                                </span>
                              )}
                            </div>
                            <div className="text-right flex items-center gap-1.5">
                              <span className="font-bold text-white">
                                {formatCurrency(ms.totalShare)}
                              </span>
                              <span className="text-[10px] text-slate-400">
                                ({ms.percentage.toFixed(0)}%)
                              </span>
                            </div>
                          </div>
                        ))}
                    </div>
                  </div>
                )}

                {/* Barra de Limite Comprometido (Incluindo parcelas futuras) */}
                <div className="space-y-1.5">
                  <div className="flex justify-between text-[11px]">
                    <span className="text-slate-400">
                      Limite comprometido:{' '}
                      <strong className="text-slate-200">
                        {formatCurrency(committedLimit)}
                      </strong>
                    </span>
                    <span className="text-emerald-400 font-medium">
                      Livre: {formatCurrency(availableLimit)}
                    </span>
                  </div>
                  <div className="w-full bg-slate-950 h-2 rounded-full overflow-hidden">
                    <div
                      className="h-full rounded-full transition-all"
                      style={{
                        width: `${Math.min(100, usagePct)}%`,
                        backgroundColor:
                          usagePct > 85
                            ? '#f43f5e'
                            : usagePct > 65
                            ? '#f59e0b'
                            : card.color,
                      }}
                    />
                  </div>
                  <div className="flex justify-between text-[10px] text-slate-500">
                    <span>{usagePct.toFixed(2)}% do limite tomado</span>
                    <span>Limite Total: {formatCurrency(card.limit)}</span>
                  </div>
                </div>
              </div>
            );
          }
        )}
      </div>
      )}

      {/* Filtro rápido de cartão */}
      <div className="flex items-center gap-2 flex-wrap">
        <button
          onClick={() => setSelectedCardId('all')}
          className={`px-3.5 py-1.5 rounded-xl text-xs font-medium transition ${
            selectedCardId === 'all'
              ? 'bg-emerald-500 text-slate-950 font-semibold'
              : 'bg-slate-900 text-slate-400 border border-slate-800 hover:text-white'
          }`}
        >
          Todos os Cartões ({filteredInvoiceTxs.length} itens)
        </button>
        {cards.map((c) => (
          <button
            key={c.id}
            onClick={() => setSelectedCardId(c.id)}
            className={`px-3.5 py-1.5 rounded-xl text-xs font-medium transition ${
              selectedCardId === c.id
                ? 'bg-emerald-500 text-slate-950 font-semibold'
                : 'bg-slate-900 text-slate-400 border border-slate-800 hover:text-white'
            }`}
          >
            {c.name}
          </button>
        ))}
      </div>

      {/* Painel Duplo: Compras Parceladas Ativas + Assinaturas Recorrentes */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Compras Parceladas */}
        <div className="bg-slate-900/90 border border-slate-800 rounded-2xl p-5">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h3 className="text-sm font-bold text-white flex items-center gap-2">
                <Layers className="w-4 h-4 text-violet-400" />
                Compras Parceladas neste Mês ({activeInstallments.length})
              </h3>
              <p className="text-xs text-slate-400">
                Acompanhe o andamento das parcelas e quanto falta para acabar
              </p>
            </div>
            <span className="text-xs font-bold text-violet-300 bg-violet-500/15 px-2.5 py-1 rounded-lg">
              {formatCurrency(
                activeInstallments.reduce((acc, t) => acc + t.amount, 0)
              )}
              /mês
            </span>
          </div>

          {activeInstallments.length === 0 ? (
            <div className="text-center py-8 text-xs text-slate-500">
              Nenhuma compra parcelada ativa neste mês para o filtro selecionado.
            </div>
          ) : (
            <div className="space-y-3">
              {activeInstallments.map((tx) => {
                const cur = tx.installmentCurrent || 1;
                const tot = tx.installmentTotal || 1;
                const remainingMonths = tot - cur;
                const remainingValue = remainingMonths * tx.amount;
                const pctProgress = (cur / tot) * 100;
                const card = cards.find((c) => c.id === tx.cardId);

                return (
                  <div
                    key={tx.id}
                    className="bg-slate-950/70 border border-slate-800/80 rounded-xl p-3.5 space-y-2"
                  >
                    <div className="flex items-start justify-between">
                      <div>
                        <div className="text-sm font-semibold text-white">
                          {tx.description}
                        </div>
                        <div className="text-[11px] text-slate-400 flex items-center gap-2 mt-0.5">
                          <span>{card?.name}</span>
                          <span>•</span>
                          <span className="text-emerald-400 font-medium">
                            {tx.splitType === 'individual'
                              ? `De: ${
                                  memberMap[
                                    tx.usedById || tx.beneficiaryId || tx.paidById
                                  ]?.name || 'Membro'
                                }`
                              : SPLIT_TYPE_LABELS[tx.splitType]}
                          </span>
                        </div>
                      </div>
                      <div className="text-right">
                        <div className="text-sm font-bold text-white">
                          {formatCurrency(tx.amount)}
                        </div>
                        <span className="inline-block text-[10px] font-bold bg-violet-500/20 text-violet-300 px-2 py-0.5 rounded-full">
                          Parcela {cur} de {tot}
                        </span>
                      </div>
                    </div>

                    <div className="w-full bg-slate-900 h-1.5 rounded-full overflow-hidden">
                      <div
                        className="h-full bg-violet-500 rounded-full"
                        style={{ width: `${pctProgress}%` }}
                      />
                    </div>

                    <div className="flex justify-between text-[11px] text-slate-400">
                      <span>
                        Total original:{' '}
                        {formatCurrency(tx.totalPurchaseAmount || tx.amount * tot)}
                      </span>
                      <span>
                        {remainingMonths > 0
                          ? `Faltam ${remainingMonths}x (${formatCurrency(
                              remainingValue
                            )})`
                          : 'Última parcela neste mês! 🎉'}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Assinaturas Recorrentes & Itens da Fatura */}
        <div className="bg-slate-900/90 border border-slate-800 rounded-2xl p-5 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between mb-4">
              <div>
                <h3 className="text-sm font-bold text-white flex items-center gap-2">
                  <Repeat className="w-4 h-4 text-cyan-400" />
                  Assinaturas & Todos os Lançamentos da Fatura
                </h3>
                <p className="text-xs text-slate-400">
                  Itens cobrados na fatura de {formatMonthLabel(selectedMonth)}
                </p>
              </div>
              {activeRecurring.length > 0 && (
                <span className="text-xs font-semibold text-cyan-300 bg-cyan-500/15 px-2.5 py-1 rounded-lg">
                  Fixos:{' '}
                  {formatCurrency(
                    activeRecurring.reduce((acc, t) => acc + t.amount, 0)
                  )}
                </span>
              )}
            </div>

            {filteredInvoiceTxs.length === 0 ? (
              <div className="text-center py-8 text-xs text-slate-500">
                Nenhum gasto lançado neste cartão no mês selecionado.
              </div>
            ) : (
              <div className="space-y-2.5 max-h-80 overflow-y-auto pr-1">
                {filteredInvoiceTxs.map((tx) => {
                  const cat = categoryMap[tx.categoryId];
                  const card = cards.find((c) => c.id === tx.cardId);
                  return (
                    <div
                      key={tx.id}
                      className="flex items-center justify-between bg-slate-950/60 border border-slate-800/80 rounded-xl px-3.5 py-2.5"
                    >
                      <div className="flex items-center gap-3">
                        <span
                          className="w-2.5 h-2.5 rounded-full shrink-0"
                          style={{ backgroundColor: cat?.color || '#10b981' }}
                        />
                        <div>
                          <div className="text-xs font-semibold text-white flex items-center gap-1.5">
                            {tx.description}
                            {tx.isRecurring && (
                              <span className="text-[10px] bg-cyan-500/20 text-cyan-300 px-1.5 py-0.5 rounded">
                                Assinatura
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] text-slate-400 flex items-center gap-2">
                            <span>{card?.name}</span>
                            <span>•</span>
                            <span className="flex items-center gap-1">
                              <Users className="w-3 h-3 text-emerald-400" />
                              {tx.splitType === 'individual'
                                ? `Individual (${
                                    memberMap[
                                      tx.usedById || tx.beneficiaryId || tx.paidById
                                    ]?.name.split(' ')[0] || 'Membro'
                                  })`
                                : 'Compartilhado'}
                            </span>
                          </div>
                        </div>
                      </div>
                      <div className="text-right">
                        <div className="text-xs font-bold text-white">
                          {formatCurrency(tx.amount)}
                        </div>
                        <div className="text-[10px] text-slate-500">{tx.date}</div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  )}

      {/* SEÇÃO 2: CONTAS FORA DO CARTÃO & BOLETOS */}
      {activeSection === 'direct' && (
        <div className="space-y-6">
          {/* Cabeçalho */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h2 className="text-xl font-bold text-white flex items-center gap-2">
                <Receipt className="w-5 h-5 text-emerald-400" />
                Contas Fixas, Boletos & Despesas Fora do Cartão
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Controle contas de água, luz, aluguel, condomínio, boletos bancários e transferências Pix de{' '}
                <strong className="text-slate-200">{formatMonthLabel(selectedMonth)}</strong>
              </p>
            </div>
          </div>

          {/* 3 Cards de KPI */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="bg-slate-900/90 border border-slate-800 rounded-2xl p-4">
              <span className="text-xs text-slate-400">Total Fora do Cartão</span>
              <div className="text-xl font-bold text-white mt-1">
                {formatCurrency(totalDirectAmount)}
              </div>
              <div className="text-[11px] text-slate-500 mt-1">
                {directTransactions.length} contas cadastradas neste mês
              </div>
            </div>

            <div className="bg-slate-900/90 border border-slate-800 rounded-2xl p-4">
              <span className="text-xs text-slate-400 flex items-center gap-1.5 text-emerald-400">
                <CheckCircle2 className="w-3.5 h-3.5" /> Total Quitado
              </span>
              <div className="text-xl font-bold text-emerald-300 mt-1">
                {formatCurrency(totalDirectPaid)}
              </div>
              <div className="text-[11px] text-slate-500 mt-1">
                {directPaidTxs.length} contas quitadas
              </div>
            </div>

            <div className="bg-slate-900/90 border border-slate-800 rounded-2xl p-4">
              <span className="text-xs text-slate-400 flex items-center gap-1.5 text-amber-400">
                <Clock className="w-3.5 h-3.5" /> Pendente de Pagamento
              </span>
              <div className="text-xl font-bold text-amber-300 mt-1">
                {formatCurrency(totalDirectPending)}
              </div>
              <div className="text-[11px] text-slate-500 mt-1">
                {directPendingTxs.length} contas a vencer / pendentes
              </div>
            </div>
          </div>

          {/* Lista de Contas */}
          {directTransactions.length === 0 ? (
            <div className="bg-slate-900/90 border border-dashed border-slate-700 rounded-2xl p-8 text-center space-y-3">
              <Receipt className="w-8 h-8 text-emerald-400 mx-auto" />
              <div>
                <h3 className="text-sm font-bold text-white">
                  Nenhuma conta fora do cartão cadastrada para este mês
                </h3>
                <p className="text-xs text-slate-400 mt-1">
                  Cadastre contas como Aluguel, Luz, Água, Condomínio, Boletos ou Pix de {formatMonthLabel(selectedMonth)}.
                </p>
              </div>
              {onOpenNewDirectExpense && (
                <button
                  onClick={onOpenNewDirectExpense}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-bold transition shadow-lg shadow-emerald-500/20"
                >
                  <Plus className="w-4 h-4" />
                  Cadastrar Primeira Conta ou Boleto
                </button>
              )}
            </div>
          ) : (
            <div className="bg-slate-900/90 border border-slate-800 rounded-2xl overflow-hidden divide-y divide-slate-800/80">
              <div className="px-5 py-3 bg-slate-950/60 flex items-center justify-between text-xs font-semibold text-slate-400">
                <span>Contas & Boletos ({directTransactions.length})</span>
                <span>Valor & Responsáveis</span>
              </div>
              {directTransactions.map((tx) => {
                const cat = categoryMap[tx.categoryId];
                const payer = memberMap[tx.paidById];
                const beneficiary = memberMap[tx.beneficiaryId || tx.paidById];
                const isIndividual = tx.splitType === 'individual';

                return (
                  <div
                    key={tx.id}
                    className="p-4 sm:px-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-800/40 transition"
                  >
                    <div className="flex items-start gap-3">
                      {/* Botão de Toggle Pago / Pendente */}
                      <button
                        onClick={() => onTogglePaid && onTogglePaid(tx.id)}
                        title={
                          tx.isPaid
                            ? 'Quitado — clique para marcar como pendente'
                            : 'Marcar como quitado'
                        }
                        className={`mt-0.5 p-1 rounded-lg transition ${
                          tx.isPaid
                            ? 'text-emerald-400 hover:text-emerald-300 bg-emerald-500/10'
                            : 'text-amber-400 hover:text-amber-300 bg-amber-500/10'
                        }`}
                      >
                        {tx.isPaid ? (
                          <CheckCircle2 className="w-5 h-5" />
                        ) : (
                          <Clock className="w-5 h-5" />
                        )}
                      </button>

                      <div className="space-y-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-sm font-bold text-white">
                            {tx.description}
                          </span>
                          {cat && (
                            <span
                              className="px-2 py-0.5 rounded-md text-[10px] font-semibold"
                              style={{
                                backgroundColor: `${cat.color}20`,
                                color: cat.color,
                              }}
                            >
                              {cat.name}
                            </span>
                          )}
                          <span className="px-2 py-0.5 rounded-md text-[10px] font-semibold bg-slate-800 text-slate-300 uppercase">
                            {tx.paymentMethod === 'boleto'
                              ? 'Boleto'
                              : tx.paymentMethod === 'pix'
                              ? 'Pix'
                              : tx.paymentMethod === 'debit'
                              ? 'Débito'
                              : 'Dinheiro'}
                          </span>
                          {tx.isRecurring && (
                            <span className="px-2 py-0.5 rounded-md text-[10px] font-semibold bg-blue-500/15 text-blue-300 flex items-center gap-1">
                              <Repeat className="w-3 h-3" /> Recorrente
                            </span>
                          )}
                        </div>

                        <div className="flex items-center gap-3 text-xs text-slate-400 flex-wrap">
                          <span>Data: {tx.date}</span>
                          <span>•</span>
                          <span>
                            Pago por: <strong className="text-slate-200">{payer?.name || 'N/A'}</strong>
                          </span>
                          <span>•</span>
                          <span>
                            Divisão:{' '}
                            <strong className="text-emerald-400">
                              {isIndividual
                                ? `100% de ${beneficiary?.name || 'N/A'}`
                                : SPLIT_TYPE_LABELS[tx.splitType] || 'Compartilhado'}
                            </strong>
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center justify-between sm:justify-end gap-3 flex-wrap shrink-0">
                      <div className="text-right">
                        <div
                          className={`text-base font-bold ${
                            tx.isPaid ? 'text-emerald-300' : 'text-white'
                          }`}
                        >
                          {formatCurrency(tx.amount)}
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => onTogglePaid && onTogglePaid(tx.id)}
                        aria-pressed={tx.isPaid}
                        title={
                          tx.isPaid
                            ? 'Quitado — clique para marcar como pendente'
                            : 'Marcar como quitado'
                        }
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border text-xs font-bold transition ${
                          tx.isPaid
                            ? 'bg-emerald-500/20 border-emerald-500/40 text-emerald-300 hover:bg-emerald-500/30'
                            : 'bg-slate-950 border-amber-500/40 text-amber-300 hover:bg-emerald-500/15 hover:border-emerald-500/40 hover:text-emerald-300'
                        }`}
                      >
                        {tx.isPaid ? (
                          <>
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            Quitado
                          </>
                        ) : (
                          <>
                            <Clock className="w-3.5 h-3.5" />
                            Marcar quitado
                          </>
                        )}
                      </button>

                      <div className="flex items-center gap-1">
                        {onEditTransaction && (
                          <button
                            onClick={() => onEditTransaction(tx)}
                            title="Editar lançamento"
                            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition"
                          >
                            <Edit2 className="w-4 h-4" />
                          </button>
                        )}
                        {onDeleteTransaction && (
                          <button
                            onClick={() => onDeleteTransaction(tx, false)}
                            title="Excluir lançamento"
                            className="p-1.5 rounded-lg text-slate-400 hover:text-rose-400 hover:bg-slate-800 transition"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Modal de Novo / Alterar Cartão */}
      {showNewCardModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4 overflow-y-auto">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl w-full max-w-3xl p-6 space-y-4 max-h-[85vh] overflow-y-auto">
            <h3 className="text-base font-bold text-white">
              {editingCardId
                ? 'Alterar Cartão de Crédito'
                : 'Cadastrar Cartão de Crédito'}
            </h3>
            <form onSubmit={handleCreateCard} className="space-y-4">
              <div>
                <label className="block text-xs text-slate-400 mb-1">
                  Nome do Cartão
                </label>
                <input
                  type="text"
                  required
                  placeholder="Ex: Nubank Roxinho, Inter Black..."
                  value={cardName}
                  onChange={(e) => setCardName(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3.5 py-2 text-sm text-white"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs text-slate-400 mb-1">
                    Bandeira / Emissor
                  </label>
                  <select
                    value={cardBrand}
                    onChange={(e) => setCardBrand(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-sm text-white"
                  >
                    <option value="Nubank">Nubank</option>
                    <option value="Itaú">Itaú</option>
                    <option value="Inter">Banco Inter</option>
                    <option value="C6 Bank">C6 Bank</option>
                    <option value="XP">XP Visa Infinite</option>
                    <option value="Bradesco">Bradesco</option>
                    <option value="Santander">Santander</option>
                    <option value="Outro">Outro</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs text-slate-400 mb-1">
                    Limite Total (R$)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    required
                    value={cardLimit}
                    onChange={(e) => setCardLimit(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-sm text-white"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs text-slate-400 mb-1">
                    Dia Fechamento
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={31}
                    required
                    value={closingDay}
                    onChange={(e) => setClosingDay(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-sm text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-400 mb-1">
                    Dia Vencimento
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={31}
                    required
                    value={dueDay}
                    onChange={(e) => setDueDay(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-sm text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-400 mb-1">
                    Últimos 4 dígitos
                  </label>
                  <input
                    type="text"
                    maxLength={4}
                    placeholder="1234"
                    value={lastDigits}
                    onChange={(e) => setLastDigits(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-sm text-white"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs text-slate-400 mb-1">
                    Titular do Cartão
                  </label>
                  <select
                    value={holderId}
                    onChange={(e) => setHolderId(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-sm text-white"
                  >
                    {members.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs text-slate-400 mb-1">
                    Cor do Cartão
                  </label>
                  <input
                    type="color"
                    value={cardColor}
                    onChange={(e) => setCardColor(e.target.value)}
                    className="w-full h-9 bg-slate-950 border border-slate-800 rounded-xl px-2 py-1 cursor-pointer"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => {
                    setEditingCardId(null);
                    setShowNewCardModal(false);
                  }}
                  className="px-4 py-2 rounded-xl text-xs text-slate-400 hover:text-white"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl text-xs font-semibold bg-violet-600 hover:bg-violet-500 text-white"
                >
                  {editingCardId ? 'Salvar Alterações' : 'Salvar Cartão'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
