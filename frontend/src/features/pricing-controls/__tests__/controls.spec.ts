import { beforeEach, describe, it, expect, vi } from 'vitest'
import { ref } from 'vue'
import { mount, flushPromises } from '@vue/test-utils'
import PricingVisibilityPanel from '../PricingVisibilityPanel.vue'
import ReferencePricePreview from '../ReferencePricePreview.vue'
import type { PricingFormEntry } from '@/components/admin/channel/types'
const mocks = vi.hoisted(() => ({ get:vi.fn(),set:vi.fn(),reference:vi.fn() }))
vi.mock('../api', () => ({getPricingVisibility:mocks.get,setPricingVisibility:mocks.set}))
vi.mock('@/api/admin/channels', () => ({getModelDefaultPricing:mocks.reference}))
vi.mock('vue-i18n', () => ({useI18n:()=>({t:(key:string)=>key,locale:ref('zh-CN')})}))
beforeEach(() => {
 vi.clearAllMocks()
 mocks.get.mockResolvedValue({policy:{hidden_providers:[]},providers:[{id:'openai',visible:true},{id:'anthropic',visible:true}]})
 mocks.set.mockResolvedValue({hidden_providers:['openai'],updated_at:'2026-12-10T18:00:00Z'})
 mocks.reference.mockResolvedValue({found:true,input_price:.000002,output_price:0,cache_read_price:null})
})
describe('persisted provider disclosure controls', () => {
 it('browses without writes, saves a single provider and reloads confirmed policy', async () => {
  const first=mount(PricingVisibilityPanel); await flushPromises()
  expect(mocks.set).not.toHaveBeenCalled()
  const button=first.get('button[role=switch]'); expect(button.attributes('aria-checked')).toBe('true')
  await button.trigger('click'); await flushPromises()
  expect(mocks.set).toHaveBeenCalledWith('openai',false); expect(button.attributes('aria-checked')).toBe('false'); expect(first.emitted('changed')).toHaveLength(1)
  first.unmount()
  mocks.get.mockResolvedValue({policy:{hidden_providers:['openai']},providers:[{id:'openai',visible:false}]})
  const second=mount(PricingVisibilityPanel); await flushPromises(); expect(second.get('button[role=switch]').attributes('aria-checked')).toBe('false'); second.unmount()
 })
 it('claims no last state when the settings were never read, and reads them again on request', async () => {
  mocks.get.mockRejectedValueOnce(new Error('offline')); const wrapper=mount(PricingVisibilityPanel); await flushPromises()
  expect(wrapper.findAll('button[role=switch]')).toHaveLength(0)
  expect(wrapper.get('[role=alert]').text()).not.toContain('上次确认')
  await wrapper.get('[role=alert] button').trigger('click'); await flushPromises()
  expect(wrapper.find('[role=alert]').exists()).toBe(false); expect(wrapper.findAll('button[role=switch]')).toHaveLength(2); wrapper.unmount()
 })
 it('retains confirmed state on save failure and reports error',async()=>{
  mocks.set.mockRejectedValue(new Error('failed')); const wrapper=mount(PricingVisibilityPanel); await flushPromises()
  await wrapper.get('button[role=switch]').trigger('click'); await flushPromises()
  expect(wrapper.get('button[role=switch]').attributes('aria-checked')).toBe('true'); expect(wrapper.get('[role=alert]').exists()).toBe(true); expect(wrapper.emitted('changed')).toBeUndefined(); wrapper.unmount()
 })
})
describe('reference maintenance is explicitly draft-only',()=>{
 const entry={models:['test-model'],billing_mode:'token',input_price:9,output_price:8,cache_read_price:7,intervals:[{input_price:3}],time_pricing:{timezone:'UTC',periods:[]}} as unknown as PricingFormEntry
 it('fetches only on request and does not change drafts until apply',async()=>{
  const wrapper=mount(ReferencePricePreview,{props:{entry}}); expect(mocks.reference).not.toHaveBeenCalled()
  await wrapper.get('button').trigger('click'); await flushPromises()
  expect(mocks.reference).toHaveBeenCalledWith('test-model'); expect(wrapper.emitted('update')).toBeUndefined()
  await wrapper.findAll('button').find(b=>b.text()==='应用到草稿')!.trigger('click')
  const updated=wrapper.emitted('update')![0][0] as PricingFormEntry
  expect(updated.input_price).toBe(2);expect(updated.output_price).toBe(0);expect(updated.cache_read_price).toBe(7);expect(updated.intervals).toEqual(entry.intervals);expect(wrapper.text()).toContain('请保存渠道');wrapper.unmount()
 })
 it('never emits a pricing mutation on failed fetch',async()=>{
  mocks.reference.mockRejectedValue(new Error('offline'));const wrapper=mount(ReferencePricePreview,{props:{entry}});await wrapper.get('button').trigger('click');await flushPromises();expect(wrapper.get('[role=alert]').exists()).toBe(true);expect(wrapper.emitted('update')).toBeUndefined();wrapper.unmount()
 })
})
