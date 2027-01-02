import{n as e}from"./rolldown-runtime-sJBDdmOt.js";import{D as t,E as n}from"./emotion-cVXcgnHS.js";import{n as r,t as i}from"./preview-BZkP7aMU.js";import{t as a}from"./react-BGJ90fIb.js";import{t as o}from"./react-dom-DkMnPoh_.js";import{s}from"./chunk-2VFCK2OC-CbYPBViT.js";import{n as c,t as l}from"./dist-CMoagn0a.js";import{d as u,f as d,h as f,l as p,p as ee}from"./usePositioner-7R9ZN90w.js";import{a as m,i as te,n as h,o as ne,r as re,t as ie}from"./block-icon-E5CKz-LH.js";import{n as g,r as _,t as ae}from"./reference-views-KeRaPyFz.js";import"./reference-Bfw8eYUa.js";import{i as oe,n as se,o as ce,s as le}from"./command-C_mFvk5I.js";import"./document-editor-CE4hUDqG.js";import{Cn as ue,D as de,E as v,Ht as fe,It as pe,Lt as me,Mn as he,Qn as ge,T as _e,Ut as ve,Xn as ye,Yt as be,Zt as xe,_n as Se,a as Ce,c as we,d as Te,f as Ee,i as De,ir as Oe,jn as ke,k as Ae,l as y,lr as je,nr as Me,or as Ne,p as b,rr as Pe,tt as x,u as Fe,ur as Ie,wn as Le,xn as S,yn as Re}from"./mount-editor-BjARuXWn.js";import{a as ze,c as Be,f as Ve,i as He,l as Ue,n as We,o as C,p as Ge,r as Ke,t as qe}from"./use-editor-CulO-RC0.js";import{n as w,t as Je}from"./definition-D991g868.js";import{n as Ye,t as Xe}from"./suggestion-list-Cx7svf3m.js";function Ze(e){return Se(e)?.placeholder?.(e.attrs.props??{})}function Qe(e,t){let n=e.nodeAt(t),r=n?.firstChild;return n?.type.name===`betterEditorBlock`&&r?.isTextblock&&!r.content.size?r:void 0}function $e(e){if(e.childCount!==1||e.firstChild?.childCount!==1)return;let t=Qe(e,0);return t?.type.name===`paragraph`?t:void 0}function et(e,{emptyDocument:t}){let{doc:n,selection:r}=e,i=new Map;if(r instanceof je&&r.empty){let t=me(e)?.pos;t!==void 0&&r.from===t+2&&i.set(t,`focus`)}let a=De(e);a&&i.set(be(n,a).pos,`always`);let o=$e(n);o&&i.set(0,`always`);let s=[];for(let[e,r]of i){let i=Qe(n,e),a=i===o&&t?.()||i&&Ze(i);i&&a&&s.push(Me.node(e+1,e+1+i.nodeSize,{"data-placeholder":a,"data-placeholder-when":r}))}return Pe.create(n,s)}var tt;function nt(){return(nt=e((()=>{ge(),Ie(),Oe(),pe(),S(),xe(),Ce(),tt=ye.create({addProseMirrorPlugins(){let{editor:e,options:t}=this;return[new Ne({props:{attributes(n){let r=e.isEditable&&$e(n.doc),i=r&&(t.emptyDocument?.()||Ze(r));return i?{"aria-placeholder":i}:{}},decorations:n=>e.isEditable?et(n,t):null}})]},name:`better-editor-placeholder`})})))()}function rt({node:e,getPos:t,editor:n}){let r=e,i=!1,a=!1,o=document.createElement(`div`);o.dataset.betterEditorBlock=``;let s=document.createElement(`div`);s.dataset.betterEditorBlockControls=``,s.contentEditable=`false`;let c=document.createElement(`input`);c.type=`checkbox`,c.setAttribute(`aria-label`,`Checklist item complete`);let l=document.createElement(`button`);l.type=`button`;let u=document.createElement(`div`);u.dataset.betterEditorContent=``,s.append(c,l),o.append(s,u);let d=()=>{c.disabled=!n.isEditable};n.on(`editableChange`,d);let f=()=>{o.dataset.blockId=r.attrs.id;let e=r.firstChild;o.dataset.blockType=e?.type.name??``,o.style.color=ke(e?.attrs.props?.textColor),o.style.backgroundColor=ke(e?.attrs.props?.backgroundColor,!0),c.hidden=e?.type.name!==`checkListItem`,c.checked=!!e?.attrs.props?.checked,d(),l.hidden=!de(e),i=v(n.state,r.attrs.id),a===l.hidden&&(l.hidden?n.off(`transaction`,p):n.on(`transaction`,p),a=!l.hidden),l.setAttribute(`aria-label`,i?`Expand content`:`Collapse content`),l.setAttribute(`aria-expanded`,String(!i)),l.textContent=l.hidden?``:i?`▸`:`▾`,s.hidden=c.hidden&&l.hidden,o.dataset.collapsed=String(!l.hidden&&i)};c.addEventListener(`change`,()=>{let e=t(),i=r.firstChild;e===void 0||i?.type.name!==`checkListItem`?f():n.view.dispatch(fe(n.state.tr).setNodeMarkup(e+1,void 0,{...i.attrs,props:{...i.attrs.props,checked:c.checked}}))}),l.addEventListener(`mousedown`,e=>e.preventDefault()),l.addEventListener(`click`,()=>{let e=Ae(n.state,r.attrs.id);e&&n.view.dispatch(e)});let p=()=>{i!==v(n.state,r.attrs.id)&&f()};return f(),{contentDOM:u,destroy:()=>{n.off(`transaction`,p),n.off(`editableChange`,d),c.disabled=!0},dom:o,ignoreMutation:e=>e.type!==`selection`&&(e.target===o||s.contains(e.target)),stopEvent:e=>e.target instanceof globalThis.Node&&s.contains(e.target),update(e){return e.type===r.type&&(r=e,f(),!0)}}}function it(){return(it=e((()=>{he(),_e(),ve()})))()}function at(){return ue().filter(e=>e.name===`betterEditorBlock`).map(e=>e.extend({addNodeView:()=>rt}))}function ot(){return(ot=e((()=>{Le(),it()})))()}function st({editor:e,items:t,onError:n}){let r=Be(e),i=t??(r&&Fe(Re(r.schema))),a=Ue(e=>y.getState(e.state),r),[o,s]=(0,T.useState)(!1),[c,l]=(0,T.useState)(),u=a?.query,d=a?.from;return(0,T.useEffect)(()=>{if(!r||!i)return;let e=new AbortController;return l(void 0),typeof i==`function`?(b(r,{enabled:!0,from:d,items:[],onError:n,query:u??``}),u===void 0?(s(!1),()=>e.abort()):(s(!0),Promise.resolve().then(()=>i(u,{editor:r,signal:e.signal})).then(t=>{let i=y.getState(r.state);e.signal.aborted||r.isDestroyed||i?.query!==u||i.from!==d||(b(r,{enabled:!0,from:d,items:t,onError:n,query:u}),s(!1))}).catch(t=>{!e.signal.aborted&&!r.isDestroyed&&(s(!1),l(t),n?.(t))}),()=>e.abort())):(s(!1),b(r,{enabled:!0,items:i,onError:n}),()=>e.abort())},[r,i,u,d,n]),(0,T.useEffect)(()=>()=>{r&&!r.isDestroyed&&b(r,{enabled:!1,items:[]})},[r]),{dismiss:()=>{r&&!r.isDestroyed&&r.view.dispatch(r.state.tr.setMeta(y,{dismiss:!0}))},editor:r,error:c,loading:o,query:a,select:e=>r?Te(r,e):!1}}function ct(e){let t=[];for(let n of e){let e=t.at(-1);e&&e.group===n.group?e.items.push(n):t.push({group:n.group,items:[n]})}return t}function lt({editor:e,items:t,empty:n=`No commands found`,loadingContent:r=`Loading commands…`,errorContent:i=`Commands could not be loaded`,onError:a,portalContainer:o,...s}){let{editor:c,query:m,loading:h,error:ne,select:re}=st({editor:e,items:t,onError:a}),g=te({middleware:[u(4),p(),d({padding:8}),ee({apply:({availableHeight:e,elements:t})=>{t.floating.style.maxHeight=`${Math.max(0,Math.min(340,e))}px`},padding:8})],open:!!m,placement:`bottom-start`,strategy:`fixed`,whileElementsMounted:f});if((0,T.useEffect)(()=>{c&&m&&(g.refs.setPositionReference({contextElement:c.view.dom,getBoundingClientRect:()=>{if(c.isDestroyed)return new DOMRect;let e=c.view.coordsAtPos(m.from);return new DOMRect(e.left,e.top,e.right-e.left,e.bottom-e.top)}}),g.update())},[c,m,g.refs,g.update]),!c||!m||c.view.composing)return null;let _=h?r:ne?i:m.items.length?void 0:n;return(0,ut.createPortal)((0,E.jsx)(Xe,{...s,ref:g.refs.setFloating,className:l(`[&_[cmdk-list]]:max-h-none`,s.className),active:m.items[m.index]?.id,busy:h,"data-tiptap-controls":``,"data-tiptap-owner":c.instanceId,editor:c,label:s[`aria-label`]??`Block commands`,status:_,style:{...g.floatingStyles,...s.style},children:_===void 0&&ct(m.items).map(({group:e,items:t})=>(0,E.jsx)(se,{className:`not-first:mt-1 rounded-none not-first:border-t p-0 not-first:pt-1`,heading:e,children:t.map(e=>(0,E.jsxs)(oe,{className:`px-3 max-md:min-h-11`,disabled:e.disabled,onSelect:()=>re(e.id),value:e.id,children:[e.icon&&(0,E.jsx)(ie,{className:`text-muted-foreground`,icon:e.icon}),(0,E.jsx)(`span`,{className:`min-w-0 truncate`,children:e.title}),e.shortcut&&(0,E.jsx)(ce,{"aria-hidden":!0,className:`tracking-normal`,children:e.shortcut})]},e.id))},t[0]?.id))}),o??document.body)}var T,ut,E;function dt(){return(dt=e((()=>{le(),re(),c(),T=a(),ut=o(),S(),Ee(),we(),h(),C(),Ye(),E=s()})))()}var D,ft;function O(){return(O=e((()=>{Ee(),Je(),ne(),D={group:`Links`,icon:m,id:`link-to-note`,keywords:`mention page reference`,run:({transaction:e})=>e.insertText(`@`),shortcut:`@`,title:`Link to a note`},ft=(()=>{let e=[...Fe(w)],t=e.findIndex(e=>e.group===`Structure`);return e.splice(t,0,D),e})()})))()}function pt({blocks:e,placeholder:t,readOnly:n=!1}){let r=_(),[i]=(0,A.useState)(()=>[r.extension,...at(),tt.configure({emptyDocument:()=>t})]),{editor:a}=We({definition:w,editable:!n,extensions:i,initialBlocks:e});return(0,j.jsx)(Ve,{className:`p-8`,children:(0,j.jsxs)(ze,{editor:a,className:`journl-document-editor mx-auto max-w-2xl`,children:[(0,j.jsx)(Ke,{}),(0,j.jsx)(ae,{store:r}),(0,j.jsx)(lt,{className:`w-72 max-w-[calc(100vw-1rem)]`,items:ft})]})})}async function k(e){let t=P(e),n=await t.findByText(`Book the ferry`),r=e.querySelector(`section`)?.parentElement;if(!r)throw Error(`The note is not on screen`);let i=n.getBoundingClientRect(),a=t.getByText(`Ask Ana about the keys`).getBoundingClientRect();return await N.pointer([{coords:{clientX:i.right+12,clientY:i.top+5},keys:`[MouseLeft>]`,target:r},{coords:{clientX:a.left+40,clientY:a.top+5}}]),{release:()=>N.pointer([{keys:`[/MouseLeft]`,target:r}]),selected:()=>e.querySelectorAll(`[data-block-selected]`)}}var A,j,M,N,mt,P,F,I,L,R,z,B,V,H,U,W,G,K,q,J,Y,X,Z,Q,$,ht;function gt(){return(gt=e((()=>{n(),nt(),Ge(),ot(),He(),C(),dt(),qe(),Je(),A=a(),i(),O(),g(),j=s(),t(),{expect:M,userEvent:N,waitFor:mt,within:P}=__STORYBOOK_MODULE_TEST__,F=e=>({content:e,id:x(),type:`paragraph`}),I=(e,t)=>({content:t,id:x(),props:{level:e},type:`heading`}),L=r.meta({component:pt,parameters:{docs:{description:{component:`The blocks of a note, and what helps to write them. It can be edited.`}}},tags:[`ai-generated`]}),R={globals:{theme:`dark`}},z={globals:{viewport:{value:`mobile`}}},B=L.story({args:{blocks:[F(`Book the ferry`),F(`Ask Ana about the keys`),F(`Water the plants`)]},play:async({canvasElement:e})=>{let{release:t,selected:n}=await k(e);await mt(()=>M(n()).toHaveLength(2)),await t()}}),V=B.extend({args:{readOnly:!0},play:async({canvasElement:e})=>{let{release:t,selected:n}=await k(e);await new Promise(requestAnimationFrame),await M(document.querySelector(`.better-editor-marquee`)).toBeNull(),await M(n()).toHaveLength(0),await t()}}),H=L.story({args:{blocks:[F(``)]},play:async({canvas:e})=>{let t=await e.findByRole(`textbox`);await M(t.querySelector(`[data-placeholder]`)).toHaveAttribute(`data-placeholder`,`Type text or / for commands`)}}),U=L.story({args:{blocks:[F(``)],placeholder:`Start writing`},play:async({canvas:e})=>{let t=await e.findByRole(`textbox`);await M(t.querySelector(`[data-placeholder]`)).toHaveAttribute(`data-placeholder`,`Start writing`)}}),W=L.story({args:{blocks:[F(``)]},parameters:{a11y:{config:{rules:[{enabled:!1,id:`scrollable-region-focusable`}]}}},play:async({canvas:e,canvasElement:t})=>{await N.click(await e.findByRole(`textbox`)),await N.keyboard(`/`);let n=await P(t.ownerDocument.body).findByRole(`listbox`,{name:`Block commands`}),r=P(n).getByRole(`group`,{name:`Toggles`});await M(P(r).getAllByRole(`option`)).toHaveLength(4)}}),G=L.story({args:{blocks:[F(`The ferry leaves from pier 4.`),{children:[F(`The gate closes on time.`),{content:`Tickets are in the blue folder`,id:x(),type:`bulletListItem`}],content:`Be there 30 minutes early.`,id:x(),type:`callout`},F(`The way back is on Sunday.`)]},play:async({canvas:e})=>{let t=(await e.findByText(`Be there 30 minutes early.`)).closest(`[data-block-type="callout"]`);await M(t).toBeVisible(),await M(t).toContainElement(e.getByText(`Tickets are in the blue folder`))}}),K=L.story({args:{blocks:[{children:[F(`The gate closes on time.`)],content:`Be there 30 minutes early.`,id:x(),props:{backgroundColor:`blue`},type:`callout`}]}}),q=L.story({args:{blocks:[{id:x(),type:`tableOfContents`},I(1,`Moving house`),F(`Everything for the move in March.`),I(2,`Rooms`),I(3,`Kitchen`),F(`Two boxes of plates.`),I(3,`Bedroom`),I(2,`Costs`),F(`The van is the largest one.`)]},play:async({canvas:e})=>{let t=await e.findByRole(`navigation`,{name:`Table of contents`});await M(P(t).getAllByRole(`button`).map(e=>e.textContent)).toEqual([`Moving house`,`Rooms`,`Kitchen`,`Bedroom`,`Costs`])}}),J=H.extend(R),Y=W.extend(R),X=G.extend(R),Z=G.extend(z),Q=q.extend(R),$=q.extend(z),ht=[`SelectBlocks`,`ReadOnly`,`EmptyNote`,`EmptyJournalDay`,`SlashCommands`,`Callout`,`ColoredCallout`,`TableOfContents`,`DarkEmptyNote`,`DarkSlashCommands`,`DarkCallout`,`PhoneCallout`,`DarkTableOfContents`,`PhoneTableOfContents`],B.input.parameters={...B.input.parameters,docs:{...B.input.parameters?.docs,source:{originalSource:`meta.story({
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
})`,...q.input.parameters?.docs?.source},description:{story:`Lists the headings of the note. A click leads to one.`,...q.input.parameters?.docs?.description}}},J.input.parameters={...J.input.parameters,docs:{...J.input.parameters?.docs,source:{originalSource:`EmptyNote.extend(dark)`,...J.input.parameters?.docs?.source}}},Y.input.parameters={...Y.input.parameters,docs:{...Y.input.parameters?.docs,source:{originalSource:`SlashCommands.extend(dark)`,...Y.input.parameters?.docs?.source}}},X.input.parameters={...X.input.parameters,docs:{...X.input.parameters?.docs,source:{originalSource:`Callout.extend(dark)`,...X.input.parameters?.docs?.source}}},Z.input.parameters={...Z.input.parameters,docs:{...Z.input.parameters?.docs,source:{originalSource:`Callout.extend(phone)`,...Z.input.parameters?.docs?.source}}},Q.input.parameters={...Q.input.parameters,docs:{...Q.input.parameters?.docs,source:{originalSource:`TableOfContents.extend(dark)`,...Q.input.parameters?.docs?.source}}},$.input.parameters={...$.input.parameters,docs:{...$.input.parameters?.docs,source:{originalSource:`TableOfContents.extend(phone)`,...$.input.parameters?.docs?.source}}}})))()}gt();export{G as Callout,K as ColoredCallout,X as DarkCallout,J as DarkEmptyNote,Y as DarkSlashCommands,Q as DarkTableOfContents,U as EmptyJournalDay,H as EmptyNote,Z as PhoneCallout,$ as PhoneTableOfContents,V as ReadOnly,B as SelectBlocks,W as SlashCommands,q as TableOfContents,ht as __namedExportsOrder};