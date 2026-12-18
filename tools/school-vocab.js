// Run after rendering so model answers, notes and the bilingual review use the
// same dictionary as the passage. Keep text and punctuation out of HTML handlers.
function tokenizeText(text){return esc(text);}
function linkWords(root){
  const walker=document.createTreeWalker(root,NodeFilter.SHOW_TEXT);
  const nodes=[];
  while(walker.nextNode()){
    const node=walker.currentNode;
    if(/[A-Za-z]/.test(node.data)&&!node.parentElement.closest('select,summary,.sq-card,button:not([onclick^="openS3PointPicker"])'))nodes.push(node);
  }
  for(const node of nodes){
    const fragment=document.createDocumentFragment();
    let offset=0;
    for(const match of node.data.matchAll(/[a-z]+(?:['’‑-][a-z]+)*/gi)){
      const word=match[0],key=word.toLowerCase().replaceAll("'","’").replaceAll("‑","-");
      if(!Object.hasOwn(WORD_DICT,key)||word==="A"&&node.data[match.index+1]===")")continue;
      const token=document.createElement("span");
      token.className="word-token unlocked"+(appState.savedWords.has(key)?" saved":"");
      token.textContent=word;
      token.dataset.word=key;
      fragment.append(node.data.slice(offset,match.index),token);
      offset=match.index+word.length;
    }
    if(offset){
      fragment.append(node.data.slice(offset));
      node.replaceWith(fragment);
    }
  }
}
document.addEventListener("click",event=>{
  const word=event.target.closest("[data-word]");
  if(word&&isVocabUnlocked())handleWordClick(event,word.dataset.word,word.textContent);
},true);
