import { NextResponse } from 'next/server';

export const CATEGORIES = ['Textbooks', 'Lab Equipment', 'Electronics', 'Furniture', 'Other'] as const;
export const URGENCIES = ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'] as const;
export const RENTAL_STATES = [
  'AVAILABLE',
  'RENTAL_REQUESTED',
  'APPROVED',
  'CURRENTLY_RENTED',
  'RETURNED',
  'AVAILABLE_AGAIN',
] as const;

export function isString(v: unknown): v is string {
  return typeof v === 'string' && v.length > 0;
}

export function isNumber(v: unknown): v is number {
  return typeof v === 'number' && !Number.isNaN(v) && Number.isFinite(v);
}

export function isCategory(v: unknown): v is (typeof CATEGORIES)[number] {
  return typeof v === 'string' && (CATEGORIES as readonly string[]).includes(v);
}

export function isUrgency(v: unknown): v is (typeof URGENCIES)[number] {
  return typeof v === 'string' && (URGENCIES as readonly string[]).includes(v);
}

export function isRentalState(v: unknown): v is (typeof RENTAL_STATES)[number] {
  return typeof v === 'string' && (RENTAL_STATES as readonly string[]).includes(v);
}

export function isISODate(v: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v));
}

export function apiError(message: string, status: number) {
  return NextResponse.json({ error: message }, { status });
}

export function sanitizeId(id: string): string {
  return id.replace(/[^a-zA-Z0-9_-]/g, '');
}
