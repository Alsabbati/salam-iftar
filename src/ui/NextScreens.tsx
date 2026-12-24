'use client';
import { useEffect } from 'react';
import type { Availability, CampaignView, OrderView, PublicTable } from '@/domain/types';
import { httpApi, httpLinks, type MockInfo } from './api';
import { DonorApp } from './DonorApp';
import { MockPay } from './MockPay';
import { OrderPage } from './OrderPage';

const go = (url: string) => { location.assign(url); };
/** من داخل التضمين تُفتح صفحة الدفع في السياق العلوي. إن منعها المتصفح يبقى الرابط البديل ظاهرًا. */
const goTop = (url: string) => { try { window.open(url, '_top'); } catch { /* الرابط البديل */ } };

export function DonorScreen(p: { campaign: CampaignView; availability: Availability | null; linked?: PublicTable | null; focusCode?: string | null; embed?: boolean; parentOrigin?: string | null }) {
  const { parentOrigin, ...rest } = p;
  useEffect(() => {
    if (!p.embed || !parentOrigin || window.parent === window) return;
    const send = () => window.parent.postMessage({ type: 'salam-iftar:height', height: Math.ceil(document.querySelector('.app')!.getBoundingClientRect().height) }, parentOrigin);
    const ro = new ResizeObserver(send); ro.observe(document.querySelector('.app')!); send();
    return () => ro.disconnect();
  }, [p.embed, parentOrigin]);
  return <DonorApp {...rest} api={httpApi} links={httpLinks} checkout={p.embed ? goTop : go} />;
}
export const OrderScreen = (p: { token: string; initial: OrderView }) => <OrderPage {...p} api={httpApi} links={httpLinks} checkout={go} />;
export const MockScreen = (p: { payRef: string; info: MockInfo }) => <MockPay ref_={p.payRef} info={p.info} api={httpApi} go={go} />;
