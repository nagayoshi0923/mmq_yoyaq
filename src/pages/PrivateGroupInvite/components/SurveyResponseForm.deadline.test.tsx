// @vitest-environment jsdom
import {act} from 'react'
import {createRoot} from 'react-dom/client'
import {afterEach,beforeEach,expect,it,vi} from 'vitest'
const action=vi.fn()
vi.mock('@/lib/privateGroupGuestSession',()=>({privateGroupMemberAction:(...a:unknown[])=>action(...a)}))
vi.mock('@/lib/supabase',()=>({supabase:{}}))
const toastError=vi.fn()
vi.mock('sonner',()=>({toast:{error:(...a:unknown[])=>toastError(...a),success:vi.fn()}}))
const reportMock=vi.fn()
vi.mock('@/lib/surveyDiagnostics',()=>({reportSurveyEvent:(...a:unknown[])=>reportMock(...a)}))
import {SurveyResponseForm} from './SurveyResponseForm'
const textQ={id:'q2',question_text:'苦手な表現',question_type:'text',is_required:false,options:[],order_num:2}
const chars=[{id:'c1',name:'探偵',gender:'male'}]
const survey=(questions:unknown[],extra:Record<string,unknown>={})=>({data:{survey_enabled:true,questions,characters:chars,...extra},error:null})
beforeEach(()=>{action.mockReset();reportMock.mockReset();toastError.mockReset();Object.assign(globalThis,{IS_REACT_ACT_ENVIRONMENT:true})})
async function render(props:Record<string,unknown>){
 const host=document.createElement('div'),root=createRoot(host)
 const onClose=vi.fn(),onSubmitted=vi.fn()
 await act(async()=>root.render(<SurveyResponseForm groupId="g" memberId="m" onClose={onClose} onSubmitted={onSubmitted} {...props}/>))
 return {host,root,onClose,onSubmitted}
}
const submitButton=(host:HTMLElement)=>host.querySelector<HTMLButtonElement>('[data-testid="survey-submit"]')

afterEach(()=>{vi.useRealTimers()})

it('開いたまま回答期限を過ぎたら、送る直前に止めて送らない（#1041 P2）',async()=>{
 vi.useFakeTimers({toFake:['Date']})
 vi.setSystemTime(new Date('2030-01-01T00:00:00Z'))
 action.mockImplementation(async(_g:string,_m:string,kind:string)=>kind==='survey_read'?survey([textQ],{survey_deadline_at:'2030-01-02T00:00:00Z'}):{data:'r1',error:null})
 const {host,root,onSubmitted}=await render({hideCharacterSelection:true})
 try {
  expect(submitButton(host)!.disabled).toBe(false)
  vi.setSystemTime(new Date('2030-01-03T00:00:00Z'))
  await act(async()=>{submitButton(host)!.click()})
  expect(action).not.toHaveBeenCalledWith('g','m','survey_write',expect.anything())
  expect(toastError).toHaveBeenCalledWith(expect.stringContaining('回答期限を過ぎたため送れません'))
  expect(onSubmitted).not.toHaveBeenCalled()
 }finally{await act(async()=>root.unmount())}
})
