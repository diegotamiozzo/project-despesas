import type { SupermarketCategory } from '../types/receipt.ts';

export const CATEGORY_COLORS: Record<SupermarketCategory, string> = {
  'Mercearia Básica': '#4F46E5',
  Hortifrúti: '#15803D',
  'Açougue e Peixaria': '#B91C1C',
  'Frios e Laticínios': '#D97706',
  'Padaria e Matinais': '#B45309',
  Bebidas: '#0284C7',
  Limpeza: '#475569',
  'Higiene e Perfumaria': '#9333EA',
  'Bazar e Utilidades': '#57534E',
  'Congelados e Pratos Prontos': '#0F766E',
  'Doces e Snacks': '#BE185D',
  'Pet Shop': '#0D9488',
  Outros: '#64748B',
};

export const CATEGORY_SHORT_LABELS: Record<SupermarketCategory, string> = {
  'Mercearia Básica': 'Mercearia',
  Hortifrúti: 'Hortifrúti',
  'Açougue e Peixaria': 'Açougue',
  'Frios e Laticínios': 'Frios',
  'Padaria e Matinais': 'Padaria',
  Bebidas: 'Bebidas',
  Limpeza: 'Limpeza',
  'Higiene e Perfumaria': 'Higiene',
  'Bazar e Utilidades': 'Bazar',
  'Congelados e Pratos Prontos': 'Congelados',
  'Doces e Snacks': 'Doces',
  'Pet Shop': 'Pet Shop',
  Outros: 'Outros',
};

export const CATEGORY_DESCRIPTIONS: Record<SupermarketCategory, string> = {
  'Mercearia Básica': 'Arroz, feijão, macarrão, óleo, açúcar, café, farinhas e temperos',
  Hortifrúti: 'Frutas, legumes, verduras e ovos',
  'Açougue e Peixaria': 'Carnes bovinas, suínas, aves, peixes, linguiça e salsicha',
  'Frios e Laticínios': 'Leite, queijos, iogurtes, manteiga, requeijão, presunto e fatiados',
  'Padaria e Matinais': 'Pães, bolos, biscoitos simples, cereais e geleias',
  Bebidas: 'Água, sucos, refrigerantes, cervejas e vinhos',
  Limpeza: 'Sabão em pó, detergente, água sanitária, desinfetante e sacos de lixo',
  'Higiene e Perfumaria': 'Papel higiênico, pasta de dente, sabonete, xampu e fraldas',
  'Bazar e Utilidades': 'Pilhas, lâmpadas, utensílios domésticos e descartáveis',
  'Congelados e Pratos Prontos': 'Pizzas, lasanhas, nuggets, pão de queijo, polpas e sorvetes',
  'Doces e Snacks': 'Chocolates, balas, salgadinhos, sobremesas e biscoitos recheados',
  'Pet Shop': 'Ração, areia higiênica e petiscos',
  Outros: 'Compras esporádicas que não se encaixam nas demais',
};
