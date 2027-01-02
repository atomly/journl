import{a as e,n as t}from"./rolldown-runtime-sJBDdmOt.js";import{D as n,E as r}from"./emotion-BaNIz2fb.js";import{n as i,t as a}from"./preview-Df2a_K2L.js";import{t as o}from"./react-BGJ90fIb.js";import{t as s}from"./react-dom-DkMnPoh_.js";import{s as c}from"./chunk-242VQQM5-CCLELUHC.js";import{H as l,W as u}from"./Button-EC4u9Qz8.js";import{n as d,t as f}from"./dist-BsOty10S.js";import{i as p,n as m,r as h,t as g}from"./createLucideIcon-D1mkzGBb.js";import{c as ee,n as _,r as v,s as y,t as te}from"./reference-views-C0OAxDK9.js";import{d as ne,f as re,h as ie,l as ae,m as oe,p as se,u as ce}from"./usePositioner-1qFomTiX.js";import"./document-editor-D2HO2Qg5.js";import{At as le,B as ue,Dt as de,Et as fe,G as pe,H as me,It as he,K as ge,Lt as _e,Mt as ve,Nt as ye,Pt as be,R as xe,Rt as b,_ as x,dt as Se,f as Ce,ft as we,g as Te,gt as Ee,h as S,ht as De,jt as Oe,m as ke,mt as Ae,n as je,p as Me,t as Ne,vt as Pe,yt as Fe,z as Ie}from"./definition-k8EgG7o-.js";import{a as Le,c as Re,l as ze,m as Be,o as Ve,p as He,s as Ue,u as We}from"./schemas-tkCBz9mE.js";import{a as Ge,n as Ke,o as qe,r as Je}from"./command-Pq3pCCeW.js";import{n as Ye,t as Xe}from"./suggestion-list-BCrnkBTP.js";var C,Ze;function Qe(){return(Qe=t((()=>{m(),C={name:`at-sign`,size:24,node:[[`circle`,{cx:`12`,cy:`12`,r:`4`,key:`4exip2`}],[`path`,{d:`M16 8v5a3 3 0 0 0 6 0v-1a10 10 0 1 0-4 8`,key:`7n84p3`}]]},C.node,Ze=g(C)})))()}function $e(e){return Se(e)?.placeholder?.(e.attrs.props??{})}function w(e,t){let n=e.nodeAt(t),r=n?.firstChild;return n?.type.name===`betterEditorBlock`&&r?.isTextblock&&!r.content.size?r:void 0}function et(e){if(e.childCount!==1||e.firstChild?.childCount!==1)return;let t=w(e,0);return t?.type.name===`paragraph`?t:void 0}function tt(e,{emptyDocument:t}){let{doc:n,selection:r}=e,i=new Map;if(r instanceof he&&r.empty){let t=ge(e)?.pos;t!==void 0&&r.from===t+2&&i.set(t,`focus`)}let a=T.getState(e);typeof a==`number`&&i.set(a,`always`);let o=et(n);o&&i.set(0,`always`);let s=[];for(let[e,r]of i){let i=w(n,e),a=i===o&&t?.()||i&&$e(i);i&&a&&s.push(le.node(e+1,e+1+i.nodeSize,{"data-placeholder":a,"data-placeholder-when":r}))}return Oe.create(n,s)}function nt(e,t){let n=t instanceof Element?t.closest(`[data-better-editor-block]`):null,r=null;if(n&&e.dom.contains(n)){let t=e.posAtDOM(n,0)-1;w(e.state.doc,t)&&(r=t)}r!==T.getState(e.state)&&e.dispatch(e.state.tr.setMeta(T,{pos:r}))}var T,rt;function it(){return(it=t((()=>{de(),_e(),ve(),pe(),Ae(),T=new be(`better-editor-placeholder`),rt=fe.create({addProseMirrorPlugins(){let{editor:e,options:t}=this;return[new ye({key:T,props:{attributes(n){let r=e.isEditable&&et(n.doc),i=r&&(t.emptyDocument?.()||$e(r));return i?{"aria-placeholder":i}:{}},decorations:n=>e.isEditable?tt(n,t):null,handleDOMEvents:{pointerleave:e=>(nt(e,null),!1),pointermove:(e,t)=>(t.pointerType===`mouse`&&e.editable&&nt(e,t.buttons?null:t.target),!1)}},state:{apply(e,t){let n=e.getMeta(T);if(n)return n.pos;if(t===null||!e.docChanged)return t;let r=e.mapping.mapResult(t);return r.deleted?null:r.pos},init:()=>null}})]},name:`better-editor-placeholder`})})))()}function at({node:e,getPos:t,editor:n}){let r=e,i=!1,a=!1,o=document.createElement(`div`);o.dataset.betterEditorBlock=``;let s=document.createElement(`div`);s.dataset.betterEditorBlockControls=``,s.contentEditable=`false`;let c=document.createElement(`input`);c.type=`checkbox`,c.setAttribute(`aria-label`,`Checklist item complete`);let l=document.createElement(`button`);l.type=`button`;let u=document.createElement(`div`);u.dataset.betterEditorContent=``,s.append(c,l),o.append(s,u);let d=()=>{c.disabled=!n.isEditable};n.on(`editableChange`,d);let f=()=>{o.dataset.blockId=r.attrs.id;let e=r.firstChild;o.dataset.blockType=e?.type.name??``,o.style.color=Pe(e?.attrs.props?.textColor),o.style.backgroundColor=Pe(e?.attrs.props?.backgroundColor,!0),c.hidden=e?.type.name!==`checkListItem`,c.checked=!!e?.attrs.props?.checked,d(),l.hidden=!ue(e),i=Ie(n.state,r.attrs.id),a===l.hidden&&(l.hidden?n.off(`transaction`,p):n.on(`transaction`,p),a=!l.hidden),l.setAttribute(`aria-label`,i?`Expand content`:`Collapse content`),l.setAttribute(`aria-expanded`,String(!i)),l.textContent=l.hidden?``:i?`▸`:`▾`,s.hidden=c.hidden&&l.hidden,o.dataset.collapsed=String(!l.hidden&&i)};c.addEventListener(`change`,()=>{let e=t(),i=r.firstChild;e===void 0||i?.type.name!==`checkListItem`?f():n.view.dispatch(n.state.tr.setNodeMarkup(e+1,void 0,{...i.attrs,props:{...i.attrs.props,checked:c.checked}}))}),l.addEventListener(`mousedown`,e=>e.preventDefault()),l.addEventListener(`click`,()=>{let e=me(n.state,r.attrs.id);e&&n.view.dispatch(e)});let p=()=>{i!==Ie(n.state,r.attrs.id)&&f()};return f(),{contentDOM:u,destroy:()=>{n.off(`transaction`,p),n.off(`editableChange`,d),c.disabled=!0},dom:o,ignoreMutation:e=>e.type!==`selection`&&(e.target===o||s.contains(e.target)),stopEvent:e=>e.target instanceof globalThis.Node&&s.contains(e.target),update(e){return e.type===r.type&&(r=e,f(),!0)}}}function ot(){return(ot=t((()=>{Fe(),xe()})))()}function st(){return De().filter(e=>e.name===`betterEditorBlock`).map(e=>e.extend({addNodeView:()=>at}))}function ct(){return(ct=t((()=>{Ee(),ot()})))()}function lt(e){let t=E.useRef(()=>{});return ft(()=>{t.current=e}),E.useCallback(function(){var e=[...arguments];return t.current==null?void 0:t.current(...e)},[])}var E,ut,D,dt,ft;function pt(){return(pt=t((()=>{E=e(o(),1),ut=o(),D=typeof document<`u`?ut.useLayoutEffect:function(){},dt={...E},ft=dt.useInsertionEffect||(e=>e())})))()}function mt(){let[e,t]=O.useState(()=>k?Et():void 0);return D(()=>{e??t(Et())},[]),O.useEffect(()=>{k=!0},[]),e}function ht(){let e=new Map;return{emit(t,n){var r;(r=e.get(t))==null||r.forEach(e=>e(n))},on(t,n){e.has(t)||e.set(t,new Set),e.get(t).add(n)},off(t,n){var r;(r=e.get(t))==null||r.delete(n)}}}function gt(e){let{open:t=!1,onOpenChange:n,elements:r}=e,i=Dt(),a=O.useRef({}),[o]=O.useState(()=>ht()),s=At()!=null,[c,l]=O.useState(r.reference),u=lt((e,t,r)=>{a.current.openEvent=e?t:void 0,o.emit(`openchange`,{open:e,event:t,reason:r,nested:s}),n?.(e,t,r)}),d=O.useMemo(()=>({setPositionReference:l}),[]),f=O.useMemo(()=>({reference:c||r.reference||null,floating:r.floating||null,domReference:r.reference}),[c,r.reference,r.floating]);return O.useMemo(()=>({dataRef:a,open:t,onOpenChange:u,elements:f,events:o,floatingId:i,refs:d}),[t,u,f,o,i,d])}function _t(e){let{elements:t,...n}=e===void 0?{}:e,{nodeId:r}=n,i=gt({...n,elements:{reference:t?.reference??null,floating:t?.floating??null}}),a=n.rootContext||i,o=a.elements,[s,c]=O.useState(null),[l,d]=O.useState(null),f=o?.domReference||s,p=O.useRef(null),m=jt();D(()=>{f&&(p.current=f)},[f]);let h=oe({...n,elements:{...o,...l&&{reference:l}}}),g=O.useCallback(e=>{let t=u(e)?{getBoundingClientRect:()=>e.getBoundingClientRect(),getClientRects:()=>e.getClientRects(),contextElement:e}:e;d(t),h.refs.setReference(t)},[h.refs]),ee=O.useCallback(e=>{(u(e)||e===null)&&(p.current=e,c(e)),(u(h.refs.reference.current)||h.refs.reference.current===null||e!==null&&!u(e))&&h.refs.setReference(e)},[h.refs]),_=O.useMemo(()=>({...h.refs,setReference:ee,setPositionReference:g,domReference:p}),[h.refs,ee,g]),v=O.useMemo(()=>({...h.elements,domReference:f}),[h.elements,f]),y=O.useMemo(()=>({...h,...a,refs:_,elements:v,nodeId:r}),[h,_,v,r,a]);return D(()=>{a.dataRef.current.floatingContext=y;let e=m?.nodesRef.current.find(e=>e.id===r);e&&(e.context=y)}),O.useMemo(()=>({...h,context:y,refs:_,elements:v}),[h,_,v,y])}var O,vt,yt,bt,xt,St,Ct,wt,k,Tt,Et,Dt,Ot,kt,At,jt;function Mt(){return(Mt=t((()=>{O=e(o(),1),pt(),c(),l(),s(),ce(),vt=`ArrowLeft`,yt=`ArrowRight`,bt=`ArrowUp`,xt=`ArrowDown`,St=[vt,yt],Ct=[bt,xt],[...St,...Ct],wt={...O},k=!1,Tt=0,Et=()=>`floating-ui-`+Math.random().toString(36).slice(2,6)+Tt++,Dt=wt.useId||mt,Ot=O.createContext(null),kt=O.createContext(null),At=()=>O.useContext(Ot)?.id||null,jt=()=>O.useContext(kt)})))()}function Nt({className:e,icon:t}){return`node`in t?(0,Pt.jsx)(h,{className:e,iconNode:t.node}):(0,Pt.jsx)(t,{className:e})}var Pt;function Ft(){return(Ft=t((()=>{p(),Pt=c()})))()}function It({editor:e,items:t,onError:n}){let r=ze(e),i=t??(r&&Ce(we(r.schema))),a=We(e=>x.getState(e.state),r),[o,s]=(0,A.useState)(!1),[c,l]=(0,A.useState)(),u=a?.query,d=a?.from;return(0,A.useEffect)(()=>{if(!r||!i)return;let e=new AbortController;return l(void 0),typeof i==`function`?(S(r,{enabled:!0,from:d,items:[],onError:n,query:u??``}),u===void 0?(s(!1),()=>e.abort()):(s(!0),Promise.resolve().then(()=>i(u,{editor:r,signal:e.signal})).then(t=>{let i=x.getState(r.state);e.signal.aborted||r.isDestroyed||i?.query!==u||i.from!==d||(S(r,{enabled:!0,from:d,items:t,onError:n,query:u}),s(!1))}).catch(t=>{!e.signal.aborted&&!r.isDestroyed&&(s(!1),l(t),n?.(t))}),()=>e.abort())):(s(!1),S(r,{enabled:!0,items:i,onError:n}),()=>e.abort())},[r,i,u,d,n]),(0,A.useEffect)(()=>()=>{r&&!r.isDestroyed&&S(r,{enabled:!1,items:[]})},[r]),{dismiss:()=>{r&&!r.isDestroyed&&r.view.dispatch(r.state.tr.setMeta(x,{dismiss:!0}))},editor:r,error:c,loading:o,query:a,select:e=>r?Me(r,e):!1}}function Lt(e){let t=[];for(let n of e){let e=t.at(-1);e&&e.group===n.group?e.items.push(n):t.push({group:n.group,items:[n]})}return t}function Rt({editor:e,items:t,empty:n=`No commands found`,loadingContent:r=`Loading commands…`,errorContent:i=`Commands could not be loaded`,onError:a,portalContainer:o,...s}){let{editor:c,query:l,loading:u,error:d,select:p}=It({editor:e,items:t,onError:a}),m=_t({middleware:[ne(4),ae(),re({padding:8}),se({apply:({availableHeight:e,elements:t})=>{t.floating.style.maxHeight=`${Math.max(0,Math.min(340,e))}px`},padding:8})],open:!!l,placement:`bottom-start`,strategy:`fixed`,whileElementsMounted:ie});if((0,A.useEffect)(()=>{c&&l&&(m.refs.setPositionReference({contextElement:c.view.dom,getBoundingClientRect:()=>{if(c.isDestroyed)return new DOMRect;let e=c.view.coordsAtPos(l.from);return new DOMRect(e.left,e.top,e.right-e.left,e.bottom-e.top)}}),m.update())},[c,l,m.refs,m.update]),!c||!l||c.view.composing)return null;let h=u?r:d?i:l.items.length?void 0:n;return(0,zt.createPortal)((0,j.jsx)(Xe,{...s,ref:m.refs.setFloating,className:f(`[&_[cmdk-list]]:max-h-none`,s.className),active:l.items[l.index]?.id,busy:u,"data-tiptap-controls":``,"data-tiptap-owner":c.instanceId,editor:c,label:s[`aria-label`]??`Block commands`,status:h,style:{...m.floatingStyles,...s.style},children:h===void 0&&Lt(l.items).map(({group:e,items:t})=>(0,j.jsx)(Ke,{className:`not-first:mt-1 rounded-none not-first:border-t p-0 not-first:pt-1`,heading:e,children:t.map(e=>(0,j.jsxs)(Je,{className:`px-3 max-md:min-h-11`,disabled:e.disabled,onSelect:()=>p(e.id),value:e.id,children:[e.icon&&(0,j.jsx)(Nt,{className:`text-muted-foreground`,icon:e.icon}),(0,j.jsx)(`span`,{className:`min-w-0 truncate`,children:e.title}),e.shortcut&&(0,j.jsx)(Ge,{"aria-hidden":!0,className:`tracking-normal`,children:e.shortcut})]},e.id))},t[0]?.id))}),o??document.body)}var A,zt,j;function Bt(){return(Bt=t((()=>{qe(),Mt(),d(),A=o(),zt=s(),Ae(),ke(),Te(),Ft(),Re(),Ye(),j=c()})))()}var Vt,Ht;function Ut(){return(Ut=t((()=>{ke(),Ne(),Qe(),Vt={group:`Links`,icon:Ze,id:`link-to-note`,keywords:`mention page reference`,run:({transaction:e})=>e.insertText(`@`),shortcut:`@`,title:`Link to a note`},Ht=(()=>{let e=[...Ce(je)],t=e.findIndex(e=>e.group===`Structure`);return e.splice(t,0,Vt),e})()})))()}function Wt({blocks:e,placeholder:t,readOnly:n=!1}){let r=v(),[i]=(0,Kt.useState)(()=>[r.extension,...st(),rt.configure({emptyDocument:()=>t})]),{editor:a}=ee({definition:je,editable:!n,extensions:i,initialBlocks:e});return(0,M.jsx)(He,{className:`p-8`,children:(0,M.jsxs)(Ue,{editor:a,className:`journl-document-editor mx-auto max-w-2xl`,children:[(0,M.jsx)(Le,{}),(0,M.jsx)(te,{store:r}),(0,M.jsx)(Rt,{className:`w-72 max-w-[calc(100vw-1rem)]`,items:Ht})]})})}async function Gt(e){let t=F(e),n=await t.findByText(`Book the ferry`),r=e.querySelector(`section`)?.parentElement;if(!r)throw Error(`The note is not on screen`);let i=n.getBoundingClientRect(),a=t.getByText(`Ask Ana about the keys`).getBoundingClientRect();return await P.pointer([{coords:{clientX:i.right+12,clientY:i.top+5},keys:`[MouseLeft>]`,target:r},{coords:{clientX:a.left+40,clientY:a.top+5}}]),{release:()=>P.pointer([{keys:`[/MouseLeft]`,target:r}]),selected:()=>e.querySelectorAll(`[data-block-selected]`)}}var Kt,M,N,P,qt,F,I,L,R,z,Jt,B,V,H,U,W,G,K,q,J,Y,X,Z,Q,$,Yt;function Xt(){return(Xt=t((()=>{r(),it(),Be(),ct(),Ve(),Re(),Bt(),y(),Ne(),Kt=o(),a(),Ut(),_(),M=c(),n(),{expect:N,userEvent:P,waitFor:qt,within:F}=__STORYBOOK_MODULE_TEST__,I=e=>({content:e,id:b(),type:`paragraph`}),L=(e,t)=>({content:t,id:b(),props:{level:e},type:`heading`}),R=i.meta({component:Wt,parameters:{docs:{description:{component:`The blocks of a note, and what helps to write them. It can be edited.`}}},tags:[`ai-generated`]}),z={globals:{theme:`dark`}},Jt={globals:{viewport:{value:`mobile`}}},B=R.story({args:{blocks:[I(`Book the ferry`),I(`Ask Ana about the keys`),I(`Water the plants`)]},play:async({canvasElement:e})=>{let{release:t,selected:n}=await Gt(e);await qt(()=>N(n()).toHaveLength(2)),await t()}}),V=B.extend({args:{readOnly:!0},play:async({canvasElement:e})=>{let{release:t,selected:n}=await Gt(e);await new Promise(requestAnimationFrame),await N(document.querySelector(`.better-editor-marquee`)).toBeNull(),await N(n()).toHaveLength(0),await t()}}),H=R.story({args:{blocks:[I(``)]},play:async({canvas:e})=>{let t=await e.findByRole(`textbox`);await N(t.querySelector(`[data-placeholder]`)).toHaveAttribute(`data-placeholder`,`Type text or / for commands`)}}),U=R.story({args:{blocks:[I(``)],placeholder:`Start writing`},play:async({canvas:e})=>{let t=await e.findByRole(`textbox`);await N(t.querySelector(`[data-placeholder]`)).toHaveAttribute(`data-placeholder`,`Start writing`)}}),W=R.story({args:{blocks:[I(``)]},parameters:{a11y:{config:{rules:[{enabled:!1,id:`scrollable-region-focusable`}]}}},play:async({canvas:e,canvasElement:t})=>{await P.click(await e.findByRole(`textbox`)),await P.keyboard(`/`);let n=await F(t.ownerDocument.body).findByRole(`listbox`,{name:`Block commands`}),r=F(n).getByRole(`group`,{name:`Toggles`});await N(F(r).getAllByRole(`option`)).toHaveLength(4)}}),G=R.story({args:{blocks:[I(`The ferry leaves from pier 4.`),{children:[I(`The gate closes on time.`),{content:`Tickets are in the blue folder`,id:b(),type:`bulletListItem`}],content:`Be there 30 minutes early.`,id:b(),type:`callout`},I(`The way back is on Sunday.`)]},play:async({canvas:e})=>{let t=(await e.findByText(`Be there 30 minutes early.`)).closest(`[data-block-type="callout"]`);await N(t).toBeVisible(),await N(t).toContainElement(e.getByText(`Tickets are in the blue folder`))}}),K=R.story({args:{blocks:[{children:[I(`The gate closes on time.`)],content:`Be there 30 minutes early.`,id:b(),props:{backgroundColor:`blue`},type:`callout`}]}}),q=R.story({args:{blocks:[{id:b(),type:`tableOfContents`},L(1,`Moving house`),I(`Everything for the move in March.`),L(2,`Rooms`),L(3,`Kitchen`),I(`Two boxes of plates.`),L(3,`Bedroom`),L(2,`Costs`),I(`The van is the largest one.`)]},play:async({canvas:e})=>{let t=await e.findByRole(`navigation`,{name:`Table of contents`});await N(F(t).getAllByRole(`button`).map(e=>e.textContent)).toEqual([`Moving house`,`Rooms`,`Kitchen`,`Bedroom`,`Costs`])}}),J=H.extend(z),Y=W.extend(z),X=G.extend(z),Z=G.extend(Jt),Q=q.extend(z),$=q.extend(Jt),Yt=[`SelectBlocks`,`ReadOnly`,`EmptyNote`,`EmptyJournalDay`,`SlashCommands`,`Callout`,`ColoredCallout`,`TableOfContents`,`DarkEmptyNote`,`DarkSlashCommands`,`DarkCallout`,`PhoneCallout`,`DarkTableOfContents`,`PhoneTableOfContents`],B.input.parameters={...B.input.parameters,docs:{...B.input.parameters?.docs,source:{originalSource:`meta.story({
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
})`,...q.input.parameters?.docs?.source},description:{story:`Lists the headings of the note. A click leads to one.`,...q.input.parameters?.docs?.description}}},J.input.parameters={...J.input.parameters,docs:{...J.input.parameters?.docs,source:{originalSource:`EmptyNote.extend(dark)`,...J.input.parameters?.docs?.source}}},Y.input.parameters={...Y.input.parameters,docs:{...Y.input.parameters?.docs,source:{originalSource:`SlashCommands.extend(dark)`,...Y.input.parameters?.docs?.source}}},X.input.parameters={...X.input.parameters,docs:{...X.input.parameters?.docs,source:{originalSource:`Callout.extend(dark)`,...X.input.parameters?.docs?.source}}},Z.input.parameters={...Z.input.parameters,docs:{...Z.input.parameters?.docs,source:{originalSource:`Callout.extend(phone)`,...Z.input.parameters?.docs?.source}}},Q.input.parameters={...Q.input.parameters,docs:{...Q.input.parameters?.docs,source:{originalSource:`TableOfContents.extend(dark)`,...Q.input.parameters?.docs?.source}}},$.input.parameters={...$.input.parameters,docs:{...$.input.parameters?.docs,source:{originalSource:`TableOfContents.extend(phone)`,...$.input.parameters?.docs?.source}}}})))()}Xt();export{G as Callout,K as ColoredCallout,X as DarkCallout,J as DarkEmptyNote,Y as DarkSlashCommands,Q as DarkTableOfContents,U as EmptyJournalDay,H as EmptyNote,Z as PhoneCallout,$ as PhoneTableOfContents,V as ReadOnly,B as SelectBlocks,W as SlashCommands,q as TableOfContents,Yt as __namedExportsOrder};