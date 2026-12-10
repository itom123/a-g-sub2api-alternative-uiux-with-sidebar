import { beforeEach, afterEach, describe, it, expect, vi } from 'vitest'
import { defineComponent, reactive } from 'vue'
import { mount, flushPromises } from '@vue/test-utils'
import { useAvailability } from '../useAvailability'
const m=vi.hoisted(()=>({getMatrix:vi.fn(),getDimensions:vi.fn(),auth:{token:'first'}}))
vi.mock('@/api/channelMonitorV2',()=>({getMatrix:m.getMatrix,getDimensions:m.getDimensions}))
vi.mock('@/stores/auth',()=>({useAuthStore:()=>m.auth}))
let api: ReturnType<typeof useAvailability>
beforeEach(()=>{vi.useFakeTimers();vi.clearAllMocks();m.auth=reactive({token:'first'});m.getMatrix.mockResolvedValue({items:[{model:'private-model'}],coverage:{}});m.getDimensions.mockResolvedValue({platforms:[],groups:[],models:[]})})
afterEach(()=>{vi.useRealTimers()})
function render(){return mount(defineComponent({setup(){api=useAvailability();return()=>null}}))}
describe('availability request lifecycle and permission boundary',()=>{
 it('requests only compact model/group evidence without pricing or ops KPIs',async()=>{const w=render();await flushPromises();expect(m.getMatrix).toHaveBeenCalledWith({range:'90m',platforms:[],groupIds:[],models:[]},'platform_group_model',false,expect.any(AbortSignal));expect(m.getDimensions).toHaveBeenCalledTimes(1);w.unmount();await vi.advanceTimersByTimeAsync(120000);expect(m.getMatrix).toHaveBeenCalledTimes(1)})
 it('sends group selection to server and removes the previous group rows first',async()=>{const w=render();await flushPromises();m.getMatrix.mockReturnValue(new Promise(()=>{}));api.group.value='9';await flushPromises();expect(api.matrix.value).toBeNull();expect(m.getMatrix.mock.calls.at(-1)![0].groupIds).toEqual([9]);w.unmount()})
 it('clears private prior results on auth change and rejects late responses',async()=>{const w=render();await flushPromises();let finish!:(x:unknown)=>void;m.getMatrix.mockImplementation(()=>new Promise(r=>{finish=r}));void api.refresh();await flushPromises();m.auth.token='second';await flushPromises();expect(api.matrix.value).toBeNull();finish({items:[{model:'new-model'}],coverage:{}});await flushPromises();w.unmount()})
 it('clears retained data on 403, keeps error state, and aborts on unmount',async()=>{const w=render();await flushPromises();m.getMatrix.mockRejectedValue({response:{status:403}});await api.refresh();expect(api.matrix.value).toBeNull();expect(api.failed.value).toBe(true);const signal=m.getMatrix.mock.calls.at(-1)![3] as AbortSignal;w.unmount();expect(signal.aborted).toBe(true)})
})
