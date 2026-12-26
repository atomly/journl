import{a as e,n as t}from"./rolldown-runtime-sJBDdmOt.js";import{D as n,E as r}from"./emotion-BaNIz2fb.js";import{n as i,t as a}from"./preview-DbeXNZQ5.js";import{t as o}from"./react-BGJ90fIb.js";import{t as s}from"./react-dom-DkMnPoh_.js";import{s as c}from"./chunk-242VQQM5-CCLELUHC.js";import{I as l,R as u,n as d,t as f}from"./dist-naAhVPNt.js";import{i as p,n as m,r as h,t as ee}from"./createLucideIcon-D1mkzGBb.js";import{A as te,B as g,C as _,D as v,E as ne,F as re,G as ie,H as ae,I as oe,J as se,K as ce,L as le,M as ue,N as de,O as fe,P as pe,R as me,S as he,T as ge,U as _e,V as ve,W as ye,Y as y,_ as be,b as xe,c as Se,d as Ce,f as we,g as b,h as Te,j as Ee,k as De,l as Oe,m as x,n as ke,p as Ae,q as je,r as Me,s as Ne,t as Pe,u as Fe,v as Ie,w as Le,x as Re,y as ze,z as Be}from"./reference-views-CdTio0K1.js";import"./document-editor-D2HO2Qg5.js";import{d as Ve,f as He,h as Ue,l as We,m as Ge,p as Ke,u as qe}from"./usePositioner-BqwTLBZy.js";import{a as Je,n as Ye,o as Xe,r as Ze}from"./command-CURLaq9n.js";import{n as Qe,t as $e}from"./suggestion-list-BkW44_BX.js";var et,tt;function nt(){return(nt=t((()=>{m(),et={name:`at-sign`,size:24,node:[[`circle`,{cx:`12`,cy:`12`,r:`4`,key:`4exip2`}],[`path`,{d:`M16 8v5a3 3 0 0 0 6 0v-1a10 10 0 1 0-4 8`,key:`7n84p3`}]]},et.node,tt=ee(et)})))()}function rt(e){return de(e)?.placeholder?.(e.attrs.props??{})}function S(e,t){let n=e.nodeAt(t),r=n?.firstChild;return n?.type.name===`betterEditorBlock`&&r?.isTextblock&&!r.content.size?r:void 0}function it(e){if(e.childCount!==1||e.firstChild?.childCount!==1)return;let t=S(e,0);return t?.type.name===`paragraph`?t:void 0}function at(e,{emptyDocument:t}){let{doc:n,selection:r}=e,i=new Map;if(r instanceof je&&r.empty){let t=ue(e)?.pos;t!==void 0&&r.from===t+2&&i.set(t,`focus`)}let a=C.getState(e);typeof a==`number`&&i.set(a,`always`);let o=it(n);o&&i.set(0,`always`);let s=[];for(let[e,r]of i){let i=S(n,e),a=i===o&&t?.()||i&&rt(i);i&&a&&s.push(ae.node(e+1,e+1+i.nodeSize,{"data-placeholder":a,"data-placeholder-when":r}))}return _e.create(n,s)}function ot(e,t){let n=t instanceof Element?t.closest(`[data-better-editor-block]`):null,r=null;if(n&&e.dom.contains(n)){let t=e.posAtDOM(n,0)-1;S(e.state.doc,t)&&(r=t)}r!==C.getState(e.state)&&e.dispatch(e.state.tr.setMeta(C,{pos:r}))}var C,st;function ct(){return(ct=t((()=>{ve(),se(),ye(),Ee(),re(),C=new ce(`better-editor-placeholder`),st=g.create({addProseMirrorPlugins(){let{editor:e,options:t}=this;return[new ie({key:C,props:{attributes(n){let r=e.isEditable&&it(n.doc),i=r&&(t.emptyDocument?.()||rt(r));return i?{"aria-placeholder":i}:{}},decorations:n=>e.isEditable?at(n,t):null,handleDOMEvents:{pointerleave:e=>(ot(e,null),!1),pointermove:(e,t)=>(t.pointerType===`mouse`&&e.editable&&ot(e,t.buttons?null:t.target),!1)}},state:{apply(e,t){let n=e.getMeta(C);if(n)return n.pos;if(t===null||!e.docChanged)return t;let r=e.mapping.mapResult(t);return r.deleted?null:r.pos},init:()=>null}})]},name:`better-editor-placeholder`})})))()}function lt({node:e,getPos:t,editor:n}){let r=e,i=!1,a=!1,o=document.createElement(`div`);o.dataset.betterEditorBlock=``;let s=document.createElement(`div`);s.dataset.betterEditorBlockControls=``,s.contentEditable=`false`;let c=document.createElement(`input`);c.type=`checkbox`,c.setAttribute(`aria-label`,`Checklist item complete`);let l=document.createElement(`button`);l.type=`button`;let u=document.createElement(`div`);u.dataset.betterEditorContent=``,s.append(c,l),o.append(s,u);let d=_(n),f=()=>{c.disabled=!d.snapshot()},p=d.subscribe(f),m=()=>{o.dataset.blockId=r.attrs.id;let e=r.firstChild;o.dataset.blockType=e?.type.name??``,o.style.color=me(e?.attrs.props?.textColor),o.style.backgroundColor=me(e?.attrs.props?.backgroundColor,!0),c.hidden=e?.type.name!==`checkListItem`,c.checked=!!e?.attrs.props?.checked,f(),l.hidden=!v(e),i=ne(n.state,r.attrs.id),a===l.hidden&&(l.hidden?n.off(`transaction`,h):n.on(`transaction`,h),a=!l.hidden),l.setAttribute(`aria-label`,i?`Expand content`:`Collapse content`),l.setAttribute(`aria-expanded`,String(!i)),l.textContent=l.hidden?``:i?`▸`:`▾`,s.hidden=c.hidden&&l.hidden,o.dataset.collapsed=String(!l.hidden&&i)};c.addEventListener(`change`,()=>{let e=t(),i=r.firstChild;!n.isEditable||e===void 0||i?.type.name!==`checkListItem`?m():n.view.dispatch(n.state.tr.setNodeMarkup(e+1,void 0,{...i.attrs,props:{...i.attrs.props,checked:c.checked}}))}),l.addEventListener(`mousedown`,e=>e.preventDefault()),l.addEventListener(`click`,()=>{let e=fe(n.state,r.attrs.id);e&&n.view.dispatch(e)});let h=()=>{i!==ne(n.state,r.attrs.id)&&m()};return m(),{contentDOM:u,destroy:()=>{n.off(`transaction`,h),p()},dom:o,ignoreMutation:e=>e.type!==`selection`&&(e.target===o||s.contains(e.target)),stopEvent:e=>e.target instanceof globalThis.Node&&s.contains(e.target),update(e){return e.type===r.type&&(r=e,m(),!0)}}}function ut(){return(ut=t((()=>{Be(),ge(),Le()})))()}function dt(){return oe().filter(e=>e.name===`betterEditorBlock`).map(e=>e.extend({addNodeView:()=>lt}))}function ft(){return(ft=t((()=>{le(),ut()})))()}function pt(e){let t=w.useRef(()=>{});return gt(()=>{t.current=e}),w.useCallback(function(){var e=[...arguments];return t.current==null?void 0:t.current(...e)},[])}var w,mt,T,ht,gt;function _t(){return(_t=t((()=>{w=e(o(),1),mt=o(),T=typeof document<`u`?mt.useLayoutEffect:function(){},ht={...w},gt=ht.useInsertionEffect||(e=>e())})))()}function vt(){let[e,t]=E.useState(()=>D?O():void 0);return T(()=>{e??t(O())},[]),E.useEffect(()=>{D=!0},[]),e}function yt(){let e=new Map;return{emit(t,n){var r;(r=e.get(t))==null||r.forEach(e=>e(n))},on(t,n){e.has(t)||e.set(t,new Set),e.get(t).add(n)},off(t,n){var r;(r=e.get(t))==null||r.delete(n)}}}function bt(e){let{open:t=!1,onOpenChange:n,elements:r}=e,i=At(),a=E.useRef({}),[o]=E.useState(()=>yt()),s=Nt()!=null,[c,l]=E.useState(r.reference),u=pt((e,t,r)=>{a.current.openEvent=e?t:void 0,o.emit(`openchange`,{open:e,event:t,reason:r,nested:s}),n?.(e,t,r)}),d=E.useMemo(()=>({setPositionReference:l}),[]),f=E.useMemo(()=>({reference:c||r.reference||null,floating:r.floating||null,domReference:r.reference}),[c,r.reference,r.floating]);return E.useMemo(()=>({dataRef:a,open:t,onOpenChange:u,elements:f,events:o,floatingId:i,refs:d}),[t,u,f,o,i,d])}function xt(e){let{elements:t,...n}=e===void 0?{}:e,{nodeId:r}=n,i=bt({...n,elements:{reference:t?.reference??null,floating:t?.floating??null}}),a=n.rootContext||i,o=a.elements,[s,c]=E.useState(null),[l,d]=E.useState(null),f=o?.domReference||s,p=E.useRef(null),m=Pt();T(()=>{f&&(p.current=f)},[f]);let h=Ge({...n,elements:{...o,...l&&{reference:l}}}),ee=E.useCallback(e=>{let t=u(e)?{getBoundingClientRect:()=>e.getBoundingClientRect(),getClientRects:()=>e.getClientRects(),contextElement:e}:e;d(t),h.refs.setReference(t)},[h.refs]),te=E.useCallback(e=>{(u(e)||e===null)&&(p.current=e,c(e)),(u(h.refs.reference.current)||h.refs.reference.current===null||e!==null&&!u(e))&&h.refs.setReference(e)},[h.refs]),g=E.useMemo(()=>({...h.refs,setReference:te,setPositionReference:ee,domReference:p}),[h.refs,te,ee]),_=E.useMemo(()=>({...h.elements,domReference:f}),[h.elements,f]),v=E.useMemo(()=>({...h,...a,refs:g,elements:_,nodeId:r}),[h,g,_,r,a]);return T(()=>{a.dataRef.current.floatingContext=v;let e=m?.nodesRef.current.find(e=>e.id===r);e&&(e.context=v)}),E.useMemo(()=>({...h,context:v,refs:g,elements:_}),[h,g,_,v])}var E,St,Ct,wt,Tt,Et,Dt,Ot,D,kt,O,At,jt,Mt,Nt,Pt;function Ft(){return(Ft=t((()=>{E=e(o(),1),_t(),c(),l(),s(),qe(),St=`ArrowLeft`,Ct=`ArrowRight`,wt=`ArrowUp`,Tt=`ArrowDown`,Et=[St,Ct],Dt=[wt,Tt],[...Et,...Dt],Ot={...E},D=!1,kt=0,O=()=>`floating-ui-`+Math.random().toString(36).slice(2,6)+kt++,At=Ot.useId||vt,jt=E.createContext(null),Mt=E.createContext(null),Nt=()=>E.useContext(jt)?.id||null,Pt=()=>E.useContext(Mt)})))()}function It({className:e,icon:t}){return`node`in t?(0,k.jsx)(h,{className:e,iconNode:t.node}):(0,k.jsx)(t,{className:e})}var k;function Lt(){return(Lt=t((()=>{p(),k=c()})))()}function Rt({editor:e,items:t,onError:n}){let r=Re(e),i=t??(r&&Ce(pe(r.schema))),a=he(e=>b.getState(e.state),r),[o,s]=(0,A.useState)(!1),[c,l]=(0,A.useState)(),u=a?.query,d=a?.from;return(0,A.useEffect)(()=>{if(!r||!i)return;let e=new AbortController;return l(void 0),typeof i==`function`?(x(r,{enabled:!0,from:d,items:[],onError:n,query:u??``}),u===void 0?(s(!1),()=>e.abort()):(s(!0),Promise.resolve().then(()=>i(u,{editor:r,signal:e.signal})).then(t=>{let i=b.getState(r.state);e.signal.aborted||r.isDestroyed||i?.query!==u||i.from!==d||(x(r,{enabled:!0,from:d,items:t,onError:n,query:u}),s(!1))}).catch(t=>{!e.signal.aborted&&!r.isDestroyed&&(s(!1),l(t),n?.(t))}),()=>e.abort())):(s(!1),x(r,{enabled:!0,items:i,onError:n}),()=>e.abort())},[r,i,u,d,n]),(0,A.useEffect)(()=>()=>{r&&!r.isDestroyed&&x(r,{enabled:!1,items:[]})},[r]),{dismiss:()=>{r&&!r.isDestroyed&&r.view.dispatch(r.state.tr.setMeta(b,{dismiss:!0}))},editor:r,error:c,loading:o,query:a,select:e=>r?we(r,e):!1}}function zt(e){let t=[];for(let n of e){let e=t.at(-1);e&&e.group===n.group?e.items.push(n):t.push({group:n.group,items:[n]})}return t}function Bt({editor:e,items:t,empty:n=`No commands found`,loadingContent:r=`Loading commands…`,errorContent:i=`Commands could not be loaded`,onError:a,portalContainer:o,...s}){let{editor:c,query:l,loading:u,error:d,select:p}=Rt({editor:e,items:t,onError:a}),m=xt({middleware:[Ve(4),We(),He({padding:8}),Ke({apply:({availableHeight:e,elements:t})=>{t.floating.style.maxHeight=`${Math.max(0,Math.min(340,e))}px`},padding:8})],open:!!l,placement:`bottom-start`,strategy:`fixed`,whileElementsMounted:Ue});if((0,A.useEffect)(()=>{c&&l&&(m.refs.setPositionReference({contextElement:c.view.dom,getBoundingClientRect:()=>{if(c.isDestroyed)return new DOMRect;let e=c.view.coordsAtPos(l.from);return new DOMRect(e.left,e.top,e.right-e.left,e.bottom-e.top)}}),m.update())},[c,l,m.refs,m.update]),!c||!l||c.view.composing)return null;let h=u?r:d?i:l.items.length?void 0:n;return(0,Vt.createPortal)((0,j.jsx)($e,{...s,ref:m.refs.setFloating,className:f(`[&_[cmdk-list]]:max-h-none`,s.className),active:l.items[l.index]?.id,busy:u,"data-tiptap-controls":``,"data-tiptap-owner":c.instanceId,editor:c,label:s[`aria-label`]??`Block commands`,status:h,style:{...m.floatingStyles,...s.style},children:h===void 0&&zt(l.items).map(({group:e,items:t})=>(0,j.jsx)(Ye,{className:`not-first:mt-1 rounded-none not-first:border-t p-0 not-first:pt-1`,heading:e,children:t.map(e=>(0,j.jsxs)(Ze,{className:`px-3 max-md:min-h-11`,disabled:e.disabled,onSelect:()=>p(e.id),value:e.id,children:[e.icon&&(0,j.jsx)(It,{className:`text-muted-foreground`,icon:e.icon}),(0,j.jsx)(`span`,{className:`min-w-0 truncate`,children:e.title}),e.shortcut&&(0,j.jsx)(Je,{"aria-hidden":!0,className:`tracking-normal`,children:e.shortcut})]},e.id))},t[0]?.id))}),o??document.body)}var A,Vt,j;function Ht(){return(Ht=t((()=>{Xe(),Ft(),d(),A=o(),Vt=s(),re(),Ae(),Te(),Lt(),xe(),Qe(),j=c()})))()}var Ut,Wt;function Gt(){return(Gt=t((()=>{Ae(),Ne(),nt(),Ut={group:`Links`,icon:tt,id:`link-to-note`,keywords:`mention page reference`,run:({transaction:e})=>e.insertText(`@`),shortcut:`@`,title:`Link to a note`},Wt=(()=>{let e=[...Ce(Se)],t=e.findIndex(e=>e.group===`Structure`);return e.splice(t,0,Ut),e})()})))()}function Kt({blocks:e,placeholder:t,readOnly:n=!1}){let r=Me(),[i]=(0,Jt.useState)(()=>[r.extension,...dt(),st.configure({emptyDocument:()=>t})]),{editor:a}=Fe({definition:Se,editable:!n,extensions:i,initialBlocks:e});return(0,M.jsx)(De,{className:`p-8`,children:(0,M.jsxs)(ze,{editor:a,className:`journl-document-editor mx-auto max-w-2xl`,children:[(0,M.jsx)(be,{}),(0,M.jsx)(Pe,{store:r}),(0,M.jsx)(Bt,{className:`w-72 max-w-[calc(100vw-1rem)]`,items:Wt})]})})}async function qt(e){let t=F(e),n=await t.findByText(`Book the ferry`),r=e.querySelector(`section`)?.parentElement;if(!r)throw Error(`The note is not on screen`);let i=n.getBoundingClientRect(),a=t.getByText(`Ask Ana about the keys`).getBoundingClientRect();return await P.pointer([{coords:{clientX:i.right+12,clientY:i.top+5},keys:`[MouseLeft>]`,target:r},{coords:{clientX:a.left+40,clientY:a.top+5}}]),{release:()=>P.pointer([{keys:`[/MouseLeft]`,target:r}]),selected:()=>e.querySelectorAll(`[data-block-selected]`)}}var Jt,M,N,P,Yt,F,I,L,R,z,Xt,B,V,H,U,W,G,K,q,J,Y,X,Z,Q,$,Zt;function Qt(){return(Qt=t((()=>{r(),ct(),te(),ft(),Ie(),xe(),Ht(),Oe(),Ne(),Jt=o(),a(),Gt(),ke(),M=c(),n(),{expect:N,userEvent:P,waitFor:Yt,within:F}=__STORYBOOK_MODULE_TEST__,I=e=>({content:e,id:y(),type:`paragraph`}),L=(e,t)=>({content:t,id:y(),props:{level:e},type:`heading`}),R=i.meta({component:Kt,parameters:{docs:{description:{component:`The blocks of a note, and what helps to write them. It can be edited.`}}},tags:[`ai-generated`]}),z={globals:{theme:`dark`}},Xt={globals:{viewport:{value:`mobile`}}},B=R.story({args:{blocks:[I(`Book the ferry`),I(`Ask Ana about the keys`),I(`Water the plants`)]},play:async({canvasElement:e})=>{let{release:t,selected:n}=await qt(e);await Yt(()=>N(n()).toHaveLength(2)),await t()}}),V=B.extend({args:{readOnly:!0},play:async({canvasElement:e})=>{let{release:t,selected:n}=await qt(e);await new Promise(requestAnimationFrame),await N(document.querySelector(`.better-editor-marquee`)).toBeNull(),await N(n()).toHaveLength(0),await t()}}),H=R.story({args:{blocks:[I(``)]},play:async({canvas:e})=>{let t=await e.findByRole(`textbox`);await N(t.querySelector(`[data-placeholder]`)).toHaveAttribute(`data-placeholder`,`Type text or / for commands`)}}),U=R.story({args:{blocks:[I(``)],placeholder:`Start writing`},play:async({canvas:e})=>{let t=await e.findByRole(`textbox`);await N(t.querySelector(`[data-placeholder]`)).toHaveAttribute(`data-placeholder`,`Start writing`)}}),W=R.story({args:{blocks:[I(``)]},parameters:{a11y:{config:{rules:[{enabled:!1,id:`scrollable-region-focusable`}]}}},play:async({canvas:e,canvasElement:t})=>{await P.click(await e.findByRole(`textbox`)),await P.keyboard(`/`);let n=await F(t.ownerDocument.body).findByRole(`listbox`,{name:`Block commands`}),r=F(n).getByRole(`group`,{name:`Toggles`});await N(F(r).getAllByRole(`option`)).toHaveLength(4)}}),G=R.story({args:{blocks:[I(`The ferry leaves from pier 4.`),{children:[I(`The gate closes on time.`),{content:`Tickets are in the blue folder`,id:y(),type:`bulletListItem`}],content:`Be there 30 minutes early.`,id:y(),type:`callout`},I(`The way back is on Sunday.`)]},play:async({canvas:e})=>{let t=(await e.findByText(`Be there 30 minutes early.`)).closest(`[data-block-type="callout"]`);await N(t).toBeVisible(),await N(t).toContainElement(e.getByText(`Tickets are in the blue folder`))}}),K=R.story({args:{blocks:[{children:[I(`The gate closes on time.`)],content:`Be there 30 minutes early.`,id:y(),props:{backgroundColor:`blue`},type:`callout`}]}}),q=R.story({args:{blocks:[{id:y(),type:`tableOfContents`},L(1,`Moving house`),I(`Everything for the move in March.`),L(2,`Rooms`),L(3,`Kitchen`),I(`Two boxes of plates.`),L(3,`Bedroom`),L(2,`Costs`),I(`The van is the largest one.`)]},play:async({canvas:e})=>{let t=await e.findByRole(`navigation`,{name:`Table of contents`});await N(F(t).getAllByRole(`button`).map(e=>e.textContent)).toEqual([`Moving house`,`Rooms`,`Kitchen`,`Bedroom`,`Costs`])}}),J=H.extend(z),Y=W.extend(z),X=G.extend(z),Z=G.extend(Xt),Q=q.extend(z),$=q.extend(Xt),Zt=[`SelectBlocks`,`ReadOnly`,`EmptyNote`,`EmptyJournalDay`,`SlashCommands`,`Callout`,`ColoredCallout`,`TableOfContents`,`DarkEmptyNote`,`DarkSlashCommands`,`DarkCallout`,`PhoneCallout`,`DarkTableOfContents`,`PhoneTableOfContents`],B.input.parameters={...B.input.parameters,docs:{...B.input.parameters?.docs,source:{originalSource:`meta.story({
  args: {
    blocks: [
      text("Book the ferry"),
      text("Ask Ana about the keys"),
      text("Water the plants"),
    ],
  },
  play: async ({ canvasElement }) => {
    const { release, selected } = await dragFromMargin(canvasElement);
    await waitFor(() => expect(selected()).toHaveLength(2));
    await release();
  },
})`,...B.input.parameters?.docs?.source},description:{story:`Drag from the blank space around the text to select whole blocks.`,...B.input.parameters?.docs?.description}}},V.input.parameters={...V.input.parameters,docs:{...V.input.parameters?.docs,source:{originalSource:`SelectBlocks.extend({
  args: { readOnly: true },
  play: async ({ canvasElement }) => {
    const { release, selected } = await dragFromMargin(canvasElement);
    await new Promise(requestAnimationFrame);
    await expect(document.querySelector(".better-editor-marquee")).toBeNull();
    await expect(selected()).toHaveLength(0);
    await release();
  },
})`,...V.input.parameters?.docs?.source},description:{story:`Nobody can change these blocks, so a drag selects no blocks either.`,...V.input.parameters?.docs?.description}}},H.input.parameters={...H.input.parameters,docs:{...H.input.parameters?.docs,source:{originalSource:`meta.story({
  args: { blocks: [text("")] },
  play: async ({ canvas }) => {
    const editor = await canvas.findByRole("textbox");
    await expect(editor.querySelector("[data-placeholder]")).toHaveAttribute(
      "data-placeholder",
      "Type text or / for commands",
    );
  },
})`,...H.input.parameters?.docs?.source},description:{story:`An empty note says what to do with it.`,...H.input.parameters?.docs?.description}}},U.input.parameters={...U.input.parameters,docs:{...U.input.parameters?.docs,source:{originalSource:`meta.story({
  args: { blocks: [text("")], placeholder: "Start writing" },
  play: async ({ canvas }) => {
    const editor = await canvas.findByRole("textbox");
    await expect(editor.querySelector("[data-placeholder]")).toHaveAttribute(
      "data-placeholder",
      "Start writing",
    );
  },
})`,...U.input.parameters?.docs?.source},description:{story:`An app can say something else in a note that has nothing in it yet.`,...U.input.parameters?.docs?.description}}},W.input.parameters={...W.input.parameters,docs:{...W.input.parameters?.docs,source:{originalSource:`meta.story({
  args: { blocks: [text("")] },
  parameters: {
    a11y: {
      // The keys go to the editor, which moves and scrolls this list. The rule
      // only knows that pattern from comboboxes.
      config: {
        rules: [{ enabled: false, id: "scrollable-region-focusable" }],
      },
    },
  },
  play: async ({ canvas, canvasElement }) => {
    await userEvent.click(await canvas.findByRole("textbox"));
    await userEvent.keyboard("/");
    const menu = await within(canvasElement.ownerDocument.body).findByRole(
      "listbox",
      { name: "Block commands" },
    );
    const toggles = within(menu).getByRole("group", { name: "Toggles" });
    // The toggle list, and toggle headings 1 to 3.
    await expect(within(toggles).getAllByRole("option")).toHaveLength(4);
  },
})`,...W.input.parameters?.docs?.source},description:{story:"The menu that opens after typing `/`.",...W.input.parameters?.docs?.description}}},G.input.parameters={...G.input.parameters,docs:{...G.input.parameters?.docs,source:{originalSource:`meta.story({
  args: {
    blocks: [
      text("The ferry leaves from pier 4."),
      {
        children: [
          text("The gate closes on time."),
          {
            content: "Tickets are in the blue folder",
            id: createEditorId(),
            type: "bulletListItem",
          },
        ],
        content: "Be there 30 minutes early.",
        id: createEditorId(),
        type: "callout",
      },
      text("The way back is on Sunday."),
    ],
  },
  play: async ({ canvas }) => {
    const remark = await canvas.findByText("Be there 30 minutes early.");
    const box = remark.closest('[data-block-type="callout"]');
    await expect(box).toBeVisible();
    await expect(box).toContainElement(
      canvas.getByText("Tickets are in the blue folder"),
    );
  },
})`,...G.input.parameters?.docs?.source},description:{story:`A remark that stands out from the text around it, with more blocks inside.`,...G.input.parameters?.docs?.description}}},K.input.parameters={...K.input.parameters,docs:{...K.input.parameters?.docs,source:{originalSource:`meta.story({
  args: {
    blocks: [
      {
        children: [text("The gate closes on time.")],
        content: "Be there 30 minutes early.",
        id: createEditorId(),
        props: { backgroundColor: "blue" },
        type: "callout",
      },
    ],
  },
})`,...K.input.parameters?.docs?.source},description:{story:`The color of a callout fills its whole box.`,...K.input.parameters?.docs?.description}}},q.input.parameters={...q.input.parameters,docs:{...q.input.parameters?.docs,source:{originalSource:`meta.story({
  args: {
    blocks: [
      { id: createEditorId(), type: "tableOfContents" },
      heading(1, "Moving house"),
      text("Everything for the move in March."),
      heading(2, "Rooms"),
      heading(3, "Kitchen"),
      text("Two boxes of plates."),
      heading(3, "Bedroom"),
      heading(2, "Costs"),
      text("The van is the largest one."),
    ],
  },
  play: async ({ canvas }) => {
    const contents = await canvas.findByRole("navigation", {
      name: "Table of contents",
    });
    await expect(
      within(contents)
        .getAllByRole("button")
        .map((row) => row.textContent),
    ).toEqual(["Moving house", "Rooms", "Kitchen", "Bedroom", "Costs"]);
  },
})`,...q.input.parameters?.docs?.source},description:{story:`Lists the headings of the note. A click leads to one.`,...q.input.parameters?.docs?.description}}},J.input.parameters={...J.input.parameters,docs:{...J.input.parameters?.docs,source:{originalSource:`EmptyNote.extend(dark)`,...J.input.parameters?.docs?.source}}},Y.input.parameters={...Y.input.parameters,docs:{...Y.input.parameters?.docs,source:{originalSource:`SlashCommands.extend(dark)`,...Y.input.parameters?.docs?.source}}},X.input.parameters={...X.input.parameters,docs:{...X.input.parameters?.docs,source:{originalSource:`Callout.extend(dark)`,...X.input.parameters?.docs?.source}}},Z.input.parameters={...Z.input.parameters,docs:{...Z.input.parameters?.docs,source:{originalSource:`Callout.extend(phone)`,...Z.input.parameters?.docs?.source}}},Q.input.parameters={...Q.input.parameters,docs:{...Q.input.parameters?.docs,source:{originalSource:`TableOfContents.extend(dark)`,...Q.input.parameters?.docs?.source}}},$.input.parameters={...$.input.parameters,docs:{...$.input.parameters?.docs,source:{originalSource:`TableOfContents.extend(phone)`,...$.input.parameters?.docs?.source}}}})))()}Qt();export{G as Callout,K as ColoredCallout,X as DarkCallout,J as DarkEmptyNote,Y as DarkSlashCommands,Q as DarkTableOfContents,U as EmptyJournalDay,H as EmptyNote,Z as PhoneCallout,$ as PhoneTableOfContents,V as ReadOnly,B as SelectBlocks,W as SlashCommands,q as TableOfContents,Zt as __namedExportsOrder};