import { describe, it, expect } from 'vitest'
import { referencePricePatch } from '../referenceImport'
import type { PricingFormEntry } from '@/components/admin/channel/types'
const entry = { models: ['model'], billing_mode: 'token', input_price: 9, output_price: 8, cache_write_1h_price: 7, intervals: [{ min_tokens: 200000, input_price: 123 }], time_pricing: { timezone: 'UTC', periods: [{ start_time: '12:00:00', end_time: '13:00:00', multiplier: 2 }] }, fast_multiplier: 5, opaque_future_metadata: { retained: true } } as unknown as PricingFormEntry
describe('explicit reference price import', () => {
 it('scales USD/token once, preserving genuine zero and missing existing fields', () => { const patch = referencePricePatch(entry, {found:true,input_price:0,output_price:.000003,cache_write_1h_price:null, cache_read_price:.0000001}); expect(patch).toEqual({ input_price:0, output_price:3,cache_read_price:.1 }); expect(entry.input_price).toBe(9) })
 it('preserves advanced/unknown policy when patch applied to draft', () => { const updated = {...entry,...referencePricePatch(entry,{found:true,input_price:.000002})}; expect(updated.intervals).toBe(entry.intervals); expect(updated.time_pricing).toBe(entry.time_pricing); expect(updated.fast_multiplier).toBe(5); expect(updated).toHaveProperty('opaque_future_metadata.retained',true) })
 it('cannot apply one model price to a shared-price entry', () => expect(referencePricePatch({...entry,models:['a','b']},{found:true,input_price:1})).toEqual({}))
 it('never invents prices from unavailable, negative or nonfinite fields', () => { expect(referencePricePatch(entry,{found:false,input_price:0})).toEqual({}); expect(referencePricePatch(entry,{found:true,input_price:NaN,output_price:-1})).toEqual({}) })
 it('preserves image per-request units', () => { expect(referencePricePatch({...entry,billing_mode:'image'},{found:true,billing_mode:'image',image_price:.04})).toEqual({per_request_price:.04}); expect(referencePricePatch(entry,{found:true,billing_mode:'image',image_price:.04})).toEqual({}) })
})
