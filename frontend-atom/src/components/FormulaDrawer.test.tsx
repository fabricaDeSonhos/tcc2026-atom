import {cleanup,fireEvent,render,screen,waitFor} from '@testing-library/react'
import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest'
import {FormulaDrawer} from './FormulaDrawer'
import {FormulaResult} from '@/shared/cubs-database/components/FormulaResult'
const api=vi.hoisted(()=>({get:vi.fn(),post:vi.fn(),put:vi.fn()}))
vi.mock('@/services/ApiService',()=>({apiService:api}))
const columnId='01M00000000000000000000001', propertyId='01M00000000000000000000002'
const catalog=[{id:propertyId,name:'Total',type:'numeric',databaseId:'base'}]
beforeEach(()=>{vi.clearAllMocks();api.get.mockResolvedValue(catalog);api.post.mockImplementation(async (_url,body)=>({id:columnId,name:'Fórmula',type:'formula',data:{formula:{...body.formula,revision:1}}}));api.put.mockImplementation(async (_url,body)=>({id:columnId,name:'Fórmula',type:'formula',data:{formula:{...body.formula,revision:2}}}))})
afterEach(cleanup)
const editor=()=>screen.getByRole('textbox',{name:'Expressão da fórmula'}) as HTMLTextAreaElement
describe('Formula drawer',()=>{
  it('uses an empty price as null, preserves zero, and formats the replacement in the preview', async () => {
    api.get.mockResolvedValue([
      {id:propertyId,name:'Produto',type:'extract_as',format:'currency',databaseId:'base'},
      {id:'01M00000000000000000000003',name:'Serviço',type:'extract_as',format:'currency',databaseId:'base'},
    ])
    render(<FormulaDrawer pageId="base" target={{}} onClose={vi.fn()} onSaved={vi.fn()}/>)
    await waitFor(() => expect(editor().disabled).toBe(false))
    fireEvent.change(editor(),{target:{value:'coalesce(@Produto, @Serviço) * 2'}})
    expect(screen.getByRole('button',{name:/^format\(valor, "currency", "BRL"\)/})).toBeTruthy()
    fireEvent.change(screen.getByRole('textbox',{name:'Serviço'}),{target:{value:'3500'}})
    const result = screen.getByLabelText('Resultado da prévia')
    expect(result.textContent).toMatch(/R\$\s70,00/)
    fireEvent.change(screen.getByRole('textbox',{name:'Produto'}),{target:{value:'0'}})
    expect(result.textContent).toMatch(/R\$\s0,00/)
    fireEvent.change(editor(),{target:{value:'format(@Serviço * 2, "currency", "EUR")'}})
    expect(result.textContent).toMatch(/€\s70,00/)
    expect(result.closest('[data-drawer-scroll]')?.className).toContain('overflow-auto')
    expect(screen.getByLabelText('Referências disponíveis').className).not.toContain('overflow-y-scroll')
  })
  it('opens a blank expression after switching from editing to a new column', async () => {
    const onClose = vi.fn(), onSaved = vi.fn()
    const {rerender} = render(<FormulaDrawer pageId="base" target={{column:{id:columnId,title:'Existente',type:'formula',formula:{version:1,source:'5',revision:1}}}} onClose={onClose} onSaved={onSaved}/>)
    await waitFor(() => expect(editor().value).toBe('5'))
    rerender(<FormulaDrawer pageId="base" target={{}} onClose={onClose} onSaved={onSaved}/>)
    expect(editor().value).toBe('')
    await waitFor(() => expect(editor().disabled).toBe(false))
    expect(editor().value).toBe('')
    expect(api.post).not.toHaveBeenCalled()
  })
  it('flushes valid code on blur immediately without waiting for the debounce',async()=>{
    render(<FormulaDrawer pageId="base" target={{}} onClose={vi.fn()} onSaved={vi.fn()}/>)
    await waitFor(()=>expect(editor().disabled).toBe(false))
    fireEvent.change(editor(),{target:{value:'@Total + 2'}})
    fireEvent.blur(editor())
    expect(api.post).toHaveBeenCalledTimes(1)
    expect(api.post.mock.calls[0][1].formula.source).toBe(`@columns.${propertyId} + 2`)
    await waitFor(()=>expect(screen.getByRole('status').textContent).toBe('Salva automaticamente'))
  })
  it('inserts a function immediately with focus inside parentheses',async()=>{
    render(<FormulaDrawer pageId="base" target={{}} onClose={vi.fn()} onSaved={vi.fn()}/>)
    await waitFor(()=>expect(editor().disabled).toBe(false))
    fireEvent.click(screen.getByRole('button',{name:/^if\(condição/}))
    await waitFor(()=>expect(editor().selectionStart).toBe(3))
    expect(editor().value).toBe('if()');expect(document.activeElement).toBe(editor());expect(api.post).not.toHaveBeenCalled()
  })
  it('canonicalizes references and saves valid code automatically',async()=>{
    const saved=vi.fn();render(<FormulaDrawer pageId="base" target={{}} onClose={vi.fn()} onSaved={saved}/>)
    await waitFor(()=>expect(editor().disabled).toBe(false))
    fireEvent.change(editor(),{target:{value:'@Total + 1'}})
    await waitFor(()=>expect(api.post).toHaveBeenCalledTimes(1),{timeout:2000})
    expect(api.post.mock.calls[0][1].formula.source).toBe(`@columns.${propertyId} + 1`)
    expect(saved).toHaveBeenCalledTimes(1)
    expect(screen.getByLabelText('Tipagem e referências').textContent).toContain('number')
  })
  it.each([['padStart','010'],['padEnd','100']])('offers %s in the catalog and previews and saves padded properties',async(name,expected)=>{
    render(<FormulaDrawer pageId="base" target={{}} onClose={vi.fn()} onSaved={vi.fn()}/>)
    await waitFor(()=>expect(editor().disabled).toBe(false))
    fireEvent.click(screen.getByRole('button',{name:new RegExp(`^${name}\\(texto`)}))
    expect(editor().value).toBe(`${name}()`)
    fireEvent.change(editor(),{target:{value:`${name}(toText(@Total), 3, "0")`}})
    fireEvent.change(screen.getByRole('textbox',{name:'Total'}),{target:{value:'10'}})
    expect(screen.getByLabelText('Resultado da prévia').textContent).toBe(expected)
    fireEvent.blur(editor())
    expect(api.post).toHaveBeenCalledTimes(1)
    expect(api.post.mock.calls[0][1].formula.source).toBe(`${name}(toText(@columns.${propertyId}), 3, "0")`)
    await waitFor(()=>expect(screen.getByRole('status').textContent).toBe('Salva automaticamente'))
  })
  it('inserts and saves index without inventing a position in the sample preview',async()=>{
    render(<FormulaDrawer pageId="base" target={{}} onClose={vi.fn()} onSaved={vi.fn()}/>)
    await waitFor(()=>expect(editor().disabled).toBe(false))
    fireEvent.click(screen.getByRole('button',{name:/^index\(\)/}))
    expect(editor().value).toBe('index()')
    expect(screen.getByLabelText('Tipagem e referências').textContent).toContain('number')
    expect(screen.getByLabelText('Resultado da prévia').textContent).toBe('A posição está disponível somente com uma página real.')
    fireEvent.blur(editor())
    expect(api.post.mock.calls[0][1].formula.source).toBe('index()')
    await waitFor(()=>expect(screen.getByRole('status').textContent).toBe('Salva automaticamente'))
  })
  it('offers date properties and previews and saves diffDays with times',async()=>{
    const startId='01M00000000000000000000003', endId='01M00000000000000000000004'
    api.get.mockResolvedValue([
      {id:startId,name:'Início',type:'date',databaseId:'base'},
      {id:endId,name:'Fim',type:'date',databaseId:'base'},
    ])
    render(<FormulaDrawer pageId="base" target={{}} onClose={vi.fn()} onSaved={vi.fn()}/>)
    await waitFor(()=>expect(editor().disabled).toBe(false))
    fireEvent.click(screen.getByRole('button',{name:/^diffDays\(start, end\)/}))
    expect(editor().value).toBe('diffDays()')
    await waitFor(()=>expect(editor().selectionStart).toBe(9))
    fireEvent.click(screen.getByRole('button',{name:/^@\{Início\}/}))
    expect(editor().value).toBe('diffDays(@Início)')
    fireEvent.change(editor(),{target:{value:'diffDays(@Início, @Fim)'}})

    for(const [label,date,time] of [['Início','15112026','09:15'],['Fim','15112026','15:15']]){
      fireEvent.click(screen.getByRole('button',{name:label}))
      fireEvent.click(screen.getByRole('switch',{name:'Incluir horário'}))
      fireEvent.change(screen.getByLabelText('Data'),{target:{value:date}})
      fireEvent.change(screen.getByLabelText('Horário'),{target:{value:time}})
      fireEvent.click(screen.getByRole('button',{name:'Aplicar'}))
    }
    expect(screen.getByLabelText('Resultado da prévia').textContent).toBe('6h')
    fireEvent.blur(editor())
    expect(api.post.mock.calls[0][1].formula.source).toBe(`diffDays(@columns.${startId}, @columns.${endId})`)
    await waitFor(()=>expect(screen.getByRole('status').textContent).toBe('Salva automaticamente'))
  })
  it('keeps invalid drafts from replacing the saved definition and allows closing',async()=>{
    const close=vi.fn();render(<FormulaDrawer pageId="base" target={{column:{id:columnId,title:'Fórmula',type:'formula',formula:{version:1,source:'1',revision:1}}}} onClose={close} onSaved={vi.fn()}/>)
    await waitFor(()=>expect(editor().value).toBe('1'))
    fireEvent.change(editor(),{target:{value:'1 / 0'}})
    fireEvent.click(screen.getByRole('button',{name:'Fechar editor'}))
    await waitFor(()=>expect(close).toHaveBeenCalled())
    expect(api.put).not.toHaveBeenCalled();expect(screen.getByRole('status').textContent).toContain('última fórmula salva')
  })
  it('flushes valid edits before closing and supplies the expected revision',async()=>{
    const close=vi.fn();render(<FormulaDrawer pageId="base" target={{column:{id:columnId,title:'Fórmula',type:'formula',formula:{version:1,source:'1',revision:5}}}} onClose={close} onSaved={vi.fn()}/>)
    await waitFor(()=>expect(editor().value).toBe('1'))
    fireEvent.change(editor(),{target:{value:'2'}});fireEvent.click(screen.getByRole('button',{name:'Fechar editor'}))
    await waitFor(()=>expect(close).toHaveBeenCalled())
    expect(api.put.mock.calls[0][1].formula).toEqual({version:1,source:'2',expectedRevision:5})
  })
  it('preview input edits affect only the preview',async()=>{
    render(<FormulaDrawer pageId="base" target={{column:{id:columnId,title:'Fórmula',type:'formula',formula:{version:1,source:`@columns.${propertyId} + 1`,revision:1}}}} onClose={vi.fn()} onSaved={vi.fn()}/>)
    const sample=await screen.findByRole('textbox',{name:'Total'})
    fireEvent.change(sample,{target:{value:'40'}})
    expect(screen.getByLabelText('Resultado da prévia').textContent).toBe('41');expect(api.put).not.toHaveBeenCalled()
  })
  it('keeps valid unsaved code open if the server rejects the save',async()=>{
    api.post.mockRejectedValue(new Error('Falha de rede'))
    const close=vi.fn();render(<FormulaDrawer pageId="base" target={{}} onClose={close} onSaved={vi.fn()}/>)
    await waitFor(()=>expect(editor().disabled).toBe(false))
    fireEvent.change(editor(),{target:{value:'2'}});fireEvent.click(screen.getByRole('button',{name:'Fechar editor'}))
    await waitFor(()=>expect(screen.getByRole('status').textContent).toBe('Falha de rede'))
    expect(close).not.toHaveBeenCalled();expect(editor().value).toBe('2')
    fireEvent.click(screen.getByRole('button',{name:'Descartar rascunho'}));expect(close).toHaveBeenCalledOnce()
  })
  it('renders markup as escaped text, never HTML',()=>{
    const {container}=render(<FormulaResult value={{kind:'markup',value:'<img src=x onerror=alert(1)>',color:'purple'}} />)
    expect(container.querySelector('img')).toBeNull();expect(container.textContent).toContain('<img')
  })
  it.each([
    [7_442/1_440, '5d 4h 2m'],
    [1, '1d'],
    [4, '4d'],
    [-2/1_440, '-2m'],
    [0, '0m'],
  ])('renders the duration from a saved formula value %s as %s',(value,expected)=>{
    render(<FormulaResult value={{kind:'formatted-number',value,format:'duration-days'}} />)
    expect(screen.getByText(expected)).toBeTruthy()
  })
})
