import { describe, it, expect } from 'vitest';
import {
  parseExactNumber,
  formatCurrency,
  computeFirstCompetenceMonth,
  calculateTransactionShares,
  calculateCardInvoiceBreakdowns,
  calculateMonthlySettlement,
  addMonths,
  normalizeCompetenceMonth,
} from './financeUtils';
import type { Member, CreditCard, Transaction } from '../types/finance';

describe('Finance Utilities — QA Financial Precision & Invariants', () => {
  describe('parseExactNumber & formatCurrency', () => {
    it('deve converter formatos monetários brasileiros e universais com precisão', () => {
      expect(parseExactNumber('R$ 1.250,50')).toBe(1250.5);
      expect(parseExactNumber('1.250,50')).toBe(1250.5);
      expect(parseExactNumber('1250.50')).toBe(1250.5);
      expect(parseExactNumber('  R$  99,90 ')).toBe(99.9);
      expect(parseExactNumber('0')).toBe(0);
      expect(parseExactNumber('')).toBe(0);
      expect(parseExactNumber('abc')).toBe(0);
    });

    it('deve formatar valor em padrão monetário BRL', () => {
      const formatted = formatCurrency(1250.5);
      expect(formatted).toContain('1.250,50');
      expect(formatted).toMatch(/R\$/);
    });
  });

  describe('addMonths & computeFirstCompetenceMonth', () => {
    it('deve calcular viradas de mês e ano corretamente', () => {
      expect(addMonths('2026-05', 1)).toBe('2026-06');
      expect(addMonths('2026-12', 1)).toBe('2027-01');
      expect(addMonths('2026-01', -1)).toBe('2025-12');
    });

    it('deve jogar a compra para a fatura seguinte se for no dia do fechamento ou posterior', () => {
      const card: CreditCard = {
        id: 'card-1',
        name: 'Nubank',
        brand: 'mastercard',
        lastDigits: '1234',
        limit: 5000,
        closingDay: 15,
        dueDay: 22,
        color: '#820ad1',
        holderId: 'm1',
      };

      // Compra antes do fechamento (dia 14) -> Fatura do próprio mês 2026-05
      const compBefore = computeFirstCompetenceMonth('2026-05-14', 'credit_card', card);
      expect(compBefore).toBe('2026-05');

      // Compra no dia do fechamento (dia 15) -> Fatura do mês seguinte 2026-06
      const compOnClosing = computeFirstCompetenceMonth('2026-05-15', 'credit_card', card);
      expect(compOnClosing).toBe('2026-06');

      // Compra após o fechamento (dia 20) -> Fatura do mês seguinte 2026-06
      const compAfter = computeFirstCompetenceMonth('2026-05-20', 'credit_card', card);
      expect(compAfter).toBe('2026-06');
    });

    it('deve sanitizar e normalizar competências incompletas ou anos inválidos', () => {
      // Caso do bug 202-12
      expect(normalizeCompetenceMonth('202-12')).toMatch(/^\d{4}-12$/);
      expect(addMonths('202-12', 1)).toMatch(/^\d{4}-01$/);

      // Datas truncadas ou anos intermediários durante digitação não quebram computeFirstCompetenceMonth
      expect(computeFirstCompetenceMonth('202-11-19', 'credit_card')).toMatch(/^\d{4}-\d{2}$/);
      expect(computeFirstCompetenceMonth('', 'pix')).toMatch(/^\d{4}-\d{2}$/);
      expect(normalizeCompetenceMonth('0002-12')).toBe(`${new Date().getFullYear()}-12`);
      expect(computeFirstCompetenceMonth('0002-12-07', 'credit_card')).toBe(
        `${new Date().getFullYear()}-${String(new Date().getMonth() + 1).padStart(2, '0')}`
      );
      expect(computeFirstCompetenceMonth('0202-12-07', 'credit_card')).toBe(
        `${new Date().getFullYear()}-${String(new Date().getMonth() + 1).padStart(2, '0')}`
      );

      const santanderMock: CreditCard = {
        id: 'card-test',
        name: 'Santander',
        brand: 'Santander',
        lastDigits: '3599',
        limit: 5000,
        closingDay: 18,
        dueDay: 25,
        color: '#ff0000',
        holderId: 'm1',
      };
      expect(computeFirstCompetenceMonth('2026-12-07', 'credit_card', santanderMock)).toBe('2026-12');
    });
  });

  describe('calculateTransactionShares — Divisão Justa sem Perda de Centavos', () => {
    const members: Member[] = [
      { id: 'm1', name: 'Denner', role: 'Você', avatarColor: '#3b82f6', monthlyIncome: 6000 },
      { id: 'm2', name: 'Parceiro(a)', role: 'Parceiro(a)', avatarColor: '#ec4899', monthlyIncome: 4000 },
    ];

    it('deve dividir igualmente despesas compartilhadas (shared_equal)', () => {
      const tx: Transaction = {
        id: 'tx-1',
        description: 'Supermercado',
        amount: 300,
        date: '2026-05-10',
        categoryId: 'cat-mercado',
        type: 'expense',
        paymentMethod: 'pix',
        paidById: 'm1',
        competenceMonth: '2026-05',
        splitType: 'shared_equal',
        isPaid: true,
      };

      const shares = calculateTransactionShares(tx, members);
      expect(shares['m1']).toBe(150);
      expect(shares['m2']).toBe(150);
      expect(shares['m1'] + shares['m2']).toBe(300);
    });

    it('deve atribuir 100% da despesa ao beneficiário em despesa individual', () => {
      const tx: Transaction = {
        id: 'tx-2',
        description: 'Curso Pessoal',
        amount: 250,
        date: '2026-05-12',
        categoryId: 'cat-educacao',
        type: 'expense',
        paymentMethod: 'pix',
        paidById: 'm1',
        beneficiaryId: 'm1',
        competenceMonth: '2026-05',
        splitType: 'individual',
        isPaid: true,
      };

      const shares = calculateTransactionShares(tx, members);
      expect(shares['m1']).toBe(250);
      expect(shares['m2']).toBe(0);
    });

    it('deve calcular divisão proporcional baseada na renda dos membros', () => {
      // Total de renda = 10.000 (m1=60%, m2=40%)
      const tx: Transaction = {
        id: 'tx-3',
        description: 'Aluguel Compartilhado',
        amount: 1000,
        date: '2026-05-05',
        categoryId: 'cat-moradia',
        type: 'expense',
        paymentMethod: 'pix',
        paidById: 'm1',
        competenceMonth: '2026-05',
        splitType: 'shared_proportional',
        isPaid: true,
      };

      const shares = calculateTransactionShares(tx, members);
      expect(shares['m1']).toBeCloseTo(600, 2);
      expect(shares['m2']).toBeCloseTo(400, 2);
      expect(shares['m1'] + shares['m2']).toBeCloseTo(1000, 2);
    });
  });

  describe('calculateCardInvoiceBreakdowns — Regra de Ouro (Não-Abatimento Cruzado de Cartões)', () => {
    const members: Member[] = [
      { id: 'm1', name: 'Denner', role: 'Você', avatarColor: '#3b82f6', monthlyIncome: 6000 },
      { id: 'm2', name: 'Carla', role: 'Parceiro(a)', avatarColor: '#ec4899', monthlyIncome: 4000 },
    ];

    const cards: CreditCard[] = [
      {
        id: 'card-inter',
        name: 'Inter Black',
        brand: 'mastercard',
        lastDigits: '9988',
        limit: 10000,
        closingDay: 10,
        dueDay: 17,
        color: '#ff7a00',
        holderId: 'm1',
      },
      {
        id: 'card-c6',
        name: 'C6 Carbon',
        brand: 'mastercard',
        lastDigits: '4455',
        limit: 8000,
        closingDay: 15,
        dueDay: 22,
        color: '#242424',
        holderId: 'm2',
      },
    ];

    it('deve isolar estritamente cada fatura de cartão e as cotas dos membros', () => {
      const transactions: Transaction[] = [
        // Compra no Cartão Inter (Titular Denner): Compartilhado R$ 200 (100 para cada)
        {
          id: 'tx-inter-1',
          description: 'Jantar Restaurante',
          amount: 200,
          date: '2026-05-02',
          categoryId: 'cat-restaurante',
          type: 'expense',
          paymentMethod: 'credit_card',
          cardId: 'card-inter',
          paidById: 'm1',
          competenceMonth: '2026-05',
          splitType: 'shared_equal',
          isPaid: false,
        },
        // Compra no Cartão Inter (Titular Denner): Individual da Carla R$ 150
        {
          id: 'tx-inter-2',
          description: 'Roupas da Carla',
          amount: 150,
          date: '2026-05-04',
          categoryId: 'cat-vestuario',
          type: 'expense',
          paymentMethod: 'credit_card',
          cardId: 'card-inter',
          paidById: 'm1',
          beneficiaryId: 'm2',
          competenceMonth: '2026-05',
          splitType: 'individual',
          isPaid: false,
        },
        // Compra no Cartão C6 (Titular Carla): Individual do Denner R$ 80
        {
          id: 'tx-c6-1',
          description: 'Livro Denner',
          amount: 80,
          date: '2026-05-08',
          categoryId: 'cat-livros',
          type: 'expense',
          paymentMethod: 'credit_card',
          cardId: 'card-c6',
          paidById: 'm2',
          beneficiaryId: 'm1',
          competenceMonth: '2026-05',
          splitType: 'individual',
          isPaid: false,
        },
      ];

      const breakdowns = calculateCardInvoiceBreakdowns(transactions, cards, members);
      expect(breakdowns).toHaveLength(2);

      // Fatura do Inter
      const interBreakdown = breakdowns.find((b) => b.card.id === 'card-inter');
      expect(interBreakdown).toBeDefined();
      expect(interBreakdown?.invoiceTotal).toBe(350); // 200 + 150

      // Cota do Denner no Inter: 100 (da parte dele do jantar)
      const dennerShareInter = interBreakdown?.memberShares.find((s) => s.memberId === 'm1');
      expect(dennerShareInter?.totalShare).toBe(100);

      // Cota da Carla no Inter: 100 (metade do jantar) + 150 (individual dela) = 250
      const carlaShareInter = interBreakdown?.memberShares.find((s) => s.memberId === 'm2');
      expect(carlaShareInter?.totalShare).toBe(250);

      // Soma das cotas do Inter DEVE bater exatamente com o total da fatura
      expect(dennerShareInter!.totalShare + carlaShareInter!.totalShare).toBe(350);

      // Fatura do C6
      const c6Breakdown = breakdowns.find((b) => b.card.id === 'card-c6');
      expect(c6Breakdown).toBeDefined();
      expect(c6Breakdown?.invoiceTotal).toBe(80);

      // Cota do Denner no C6: 80
      const dennerShareC6 = c6Breakdown?.memberShares.find((s) => s.memberId === 'm1');
      expect(dennerShareC6?.totalShare).toBe(80);
      expect(c6Breakdown?.memberShares.find((s) => s.memberId === 'm2')?.totalShare).toBe(0);
    });
  });

  describe('calculateMonthlySettlement — Abatimento de Lançamentos Quitados Fora do Cartão', () => {
    const members: Member[] = [
      { id: 'm1', name: 'Denner', role: 'Titular', avatarColor: '#10b981', monthlyIncome: 5000 },
      { id: 'm2', name: 'Carla', role: 'Parceira', avatarColor: '#3b82f6', monthlyIncome: 5000 },
    ];

    const cards: CreditCard[] = [
      {
        id: 'card-inter',
        name: 'Inter',
        holderId: 'm1',
        closingDay: 5,
        dueDay: 12,
        limit: 5000,
        color: '#f97316',
        brand: 'Mastercard',
      },
    ];

    it('deve descontar da cota fora do cartão e do saldo direto quando o lançamento estiver quitado (isPaid: true)', () => {
      const transactions: Transaction[] = [
        // Cartão em aberto (mantém na cota de cartões)
        {
          id: 'tx-card-1',
          description: 'Mercado no Cartão',
          amount: 200,
          date: '2026-12-01',
          categoryId: 'cat-mercado',
          type: 'expense',
          paymentMethod: 'credit_card',
          cardId: 'card-inter',
          paidById: 'm1',
          competenceMonth: '2026-12',
          splitType: 'shared_equal',
          isPaid: false,
        },
        // Fora do cartão quitado (deve ser abatido da cota fora do cartão e do saldo líquido)
        {
          id: 'tx-pix-paid',
          description: 'Internet (Quitada)',
          amount: 120,
          date: '2026-12-02',
          categoryId: 'cat-internet',
          type: 'expense',
          paymentMethod: 'pix',
          paidById: 'm1',
          competenceMonth: '2026-12',
          splitType: 'shared_equal',
          isPaid: true,
        },
        // Fora do cartão pendente (deve permanecer na cota fora do cartão)
        {
          id: 'tx-boleto-open',
          description: 'Energia (Em aberto)',
          amount: 100,
          date: '2026-12-03',
          categoryId: 'cat-energia',
          type: 'expense',
          paymentMethod: 'boleto',
          paidById: 'm1',
          competenceMonth: '2026-12',
          splitType: 'shared_equal',
          isPaid: false,
        },
      ];

      const result = calculateMonthlySettlement(transactions, members, [], cards);
      const denner = result.summaries.find((s) => s.member.id === 'm1')!;
      const carla = result.summaries.find((s) => s.member.id === 'm2')!;

      // Cartão: 100 para cada
      expect(denner.cardsResponsibility).toBe(100);
      expect(carla.cardsResponsibility).toBe(100);

      // Fora do cartão: apenas os R$ 100 em aberto (50 para cada), R$ 120 quitado foi abatido
      expect(denner.directResponsibility).toBe(50);
      expect(carla.directResponsibility).toBe(50);

      // Custo total no mês acompanha cartão + fora do cartão em aberto
      expect(denner.fairShareResponsibility).toBe(150);
      expect(carla.fairShareResponsibility).toBe(150);

      // Saldo direto e transferência consideram apenas os R$ 100 em aberto pagos por Denner
      expect(denner.directNetBalance).toBe(50);
      expect(carla.directNetBalance).toBe(-50);
      expect(result.transfers).toHaveLength(1);
      expect(result.transfers[0].amount).toBe(50);

      // Totais bruto, em aberto e quitado fora do cartão
      expect(result.totalDirectExpenses).toBe(220);
      expect(result.totalDirectOpenExpenses).toBe(100);
      expect(result.totalDirectPaidExpenses).toBe(120);
    });

    it('deve zerar cotas e transferências diretas quando todos os lançamentos fora do cartão estiverem quitados, mantendo o cartão intacto', () => {
      const transactions: Transaction[] = [
        {
          id: 'tx-card-only',
          description: 'Supermercado',
          amount: 300,
          date: '2026-12-04',
          categoryId: 'cat-mercado',
          type: 'expense',
          paymentMethod: 'credit_card',
          cardId: 'card-inter',
          paidById: 'm1',
          competenceMonth: '2026-12',
          splitType: 'shared_equal',
          isPaid: false,
        },
        {
          id: 'tx-pix-all-paid',
          description: 'Aluguel',
          amount: 1000,
          date: '2026-12-05',
          categoryId: 'cat-moradia',
          type: 'expense',
          paymentMethod: 'pix',
          paidById: 'm1',
          competenceMonth: '2026-12',
          splitType: 'shared_equal',
          isPaid: true,
        },
      ];

      const result = calculateMonthlySettlement(transactions, members, [], cards);
      const denner = result.summaries.find((s) => s.member.id === 'm1')!;
      const carla = result.summaries.find((s) => s.member.id === 'm2')!;

      expect(denner.directResponsibility).toBe(0);
      expect(carla.directResponsibility).toBe(0);
      expect(denner.directNetBalance).toBe(0);
      expect(carla.directNetBalance).toBe(0);
      expect(result.transfers).toEqual([]);
      expect(result.totalDirectOpenExpenses).toBe(0);
      expect(result.totalDirectPaidExpenses).toBe(1000);
      expect(result.totalDirectExpenses).toBe(1000);

      // Cartão permanece intacto
      expect(denner.cardsResponsibility).toBe(150);
      expect(carla.cardsResponsibility).toBe(150);
      expect(denner.fairShareResponsibility).toBe(150);
      expect(carla.fairShareResponsibility).toBe(150);
    });

    it('deve abater lançamento individual fora do cartão quitado apenas da cota do beneficiário sem afetar outro membro ou cartão', () => {
      const transactions: Transaction[] = [
        {
          id: 'tx-card-shared',
          description: 'Farmácia Cartão',
          amount: 100,
          date: '2026-12-06',
          categoryId: 'cat-saude',
          type: 'expense',
          paymentMethod: 'credit_card',
          cardId: 'card-inter',
          paidById: 'm1',
          competenceMonth: '2026-12',
          splitType: 'shared_equal',
          isPaid: false,
        },
        {
          id: 'tx-indiv-paid-m2',
          description: 'Academia Carla (Quitada)',
          amount: 180,
          date: '2026-12-07',
          categoryId: 'cat-saude',
          type: 'expense',
          paymentMethod: 'pix',
          paidById: 'm1',
          usedById: 'm2',
          beneficiaryId: 'm2',
          competenceMonth: '2026-12',
          splitType: 'individual',
          isPaid: true,
        },
        {
          id: 'tx-indiv-open-m2',
          description: 'Curso Carla (Em aberto)',
          amount: 90,
          date: '2026-12-08',
          categoryId: 'cat-educacao',
          type: 'expense',
          paymentMethod: 'boleto',
          paidById: 'm1',
          usedById: 'm2',
          beneficiaryId: 'm2',
          competenceMonth: '2026-12',
          splitType: 'individual',
          isPaid: false,
        },
      ];

      const result = calculateMonthlySettlement(transactions, members, [], cards);
      const denner = result.summaries.find((s) => s.member.id === 'm1')!;
      const carla = result.summaries.find((s) => s.member.id === 'm2')!;

      expect(denner.cardsResponsibility).toBe(50);
      expect(carla.cardsResponsibility).toBe(50);

      expect(denner.directResponsibility).toBe(0);
      expect(carla.directResponsibility).toBe(90);

      expect(denner.fairShareResponsibility).toBe(50);
      expect(carla.fairShareResponsibility).toBe(140);

      expect(denner.directNetBalance).toBe(90);
      expect(carla.directNetBalance).toBe(-90);
      expect(result.transfers).toHaveLength(1);
      expect(result.transfers[0].fromMember.id).toBe('m2');
      expect(result.transfers[0].toMember.id).toBe('m1');
      expect(result.transfers[0].amount).toBe(90);
    });

    it('deve abater da cota de cartões e do total no mês as faturas de cartão já quitadas (isPaid: true), mantendo apenas faturas em aberto', () => {
      const twoCards: CreditCard[] = [
        {
          id: 'card-santander',
          name: 'Santander',
          holderId: 'm1',
          closingDay: 18,
          dueDay: 25,
          limit: 10000,
          color: '#ff0000',
          brand: 'Santander',
        },
        {
          id: 'card-bradesco',
          name: 'Bradesco',
          holderId: 'm1',
          closingDay: 14,
          dueDay: 25,
          limit: 8000,
          color: '#ff8080',
          brand: 'Bradesco',
        },
      ];

      const transactions: Transaction[] = [
        // Santander em aberto: Denner 1000, Carla 500
        {
          id: 'tx-sant-1',
          description: 'Compra Santander Denner',
          amount: 1000,
          date: '2026-12-01',
          categoryId: 'cat-compras',
          type: 'expense',
          paymentMethod: 'credit_card',
          cardId: 'card-santander',
          paidById: 'm1',
          usedById: 'm1',
          beneficiaryId: 'm1',
          competenceMonth: '2026-12',
          splitType: 'individual',
          isPaid: false,
        },
        {
          id: 'tx-sant-2',
          description: 'Compra Santander Carla',
          amount: 500,
          date: '2026-12-02',
          categoryId: 'cat-compras',
          type: 'expense',
          paymentMethod: 'credit_card',
          cardId: 'card-santander',
          paidById: 'm1',
          usedById: 'm2',
          beneficiaryId: 'm2',
          competenceMonth: '2026-12',
          splitType: 'individual',
          isPaid: false,
        },
        // Bradesco quitado: Denner 1800, Carla 400
        {
          id: 'tx-brad-1',
          description: 'Compra Bradesco Denner',
          amount: 1800,
          date: '2026-12-03',
          categoryId: 'cat-compras',
          type: 'expense',
          paymentMethod: 'credit_card',
          cardId: 'card-bradesco',
          paidById: 'm1',
          usedById: 'm1',
          beneficiaryId: 'm1',
          competenceMonth: '2026-12',
          splitType: 'individual',
          isPaid: true,
        },
        {
          id: 'tx-brad-2',
          description: 'Compra Bradesco Carla',
          amount: 400,
          date: '2026-12-04',
          categoryId: 'cat-compras',
          type: 'expense',
          paymentMethod: 'credit_card',
          cardId: 'card-bradesco',
          paidById: 'm1',
          usedById: 'm2',
          beneficiaryId: 'm2',
          competenceMonth: '2026-12',
          splitType: 'individual',
          isPaid: true,
        },
      ];

      const result = calculateMonthlySettlement(transactions, members, [], twoCards);
      const denner = result.summaries.find((s) => s.member.id === 'm1')!;
      const carla = result.summaries.find((s) => s.member.id === 'm2')!;

      // Apenas Santander em aberto entra em cardsResponsibility e fairShareResponsibility
      expect(denner.cardsResponsibility).toBe(1000);
      expect(carla.cardsResponsibility).toBe(500);
      expect(denner.fairShareResponsibility).toBe(1000);
      expect(carla.fairShareResponsibility).toBe(500);

      // Bradesco quitado fica contabilizado em cardsPaidResponsibility
      expect(denner.cardsPaidResponsibility).toBe(1800);
      expect(carla.cardsPaidResponsibility).toBe(400);

      // Totais de faturas
      expect(result.totalCardsOpenInvoice).toBe(1500);
      expect(result.totalCardsPaidInvoice).toBe(2200);
      expect(result.totalCardsInvoice).toBe(3700);

      // Breakdown histórico das faturas permanece preservado
      const sant = result.cardBreakdowns.find((b) => b.card.id === 'card-santander');
      const brad = result.cardBreakdowns.find((b) => b.card.id === 'card-bradesco');
      expect(sant?.isPaid).toBe(false);
      expect(sant?.invoiceTotal).toBe(1500);
      expect(brad?.isPaid).toBe(true);
      expect(brad?.invoiceTotal).toBe(2200);
    });
  });
});
