import { selectNewsSlides, selectSaWireSlides, newsCaption } from '../live-feed-resilience.js';

const escape = value => String(value ?? '').replace(/[&<>"']/g, c =>
  ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

// Both scheduled feed updates and regular builds must publish the same first frame.
// Keep the publisher link usable before JS loads or if the JSON request fails.
export function renderNewsLeads(html, wire, now = Date.now()) {
  function setText(id, text) {
    const re = new RegExp('(<(h2|h3|p|span|time)\\b[^>]*\\bid="'+id+'"[^>]*>)[\\s\\S]*?(</\\2>)');
    html = html.replace(re, (_,open,tag,close) => open + escape(text) + close);
  }
  function setAttrs(id, attrs) {
    html = html.replace(new RegExp('<[^>]+\\bid="'+id+'"[^>]*>'), tag => {
      for (const [key,val] of Object.entries(attrs)) {
        const re = new RegExp(' '+key+'="[^"]*"');
        const attr = ' '+key+'="'+escape(val)+'"';
        tag = re.test(tag) ? tag.replace(re, () => attr) : tag.slice(0,-1)+attr+'>';
      }
      return tag;
    });
  }
  const [lead] = selectNewsSlides(wire, now);
  if (lead) {
    setAttrs('heroSlideLink', {href:lead.link, 'aria-label':'Read report: '+lead.title,
      'data-published-at':lead.pubDate, 'data-priority':lead.priority,
      'data-publisher':lead.sourceName, 'data-report-url':lead.reportUrl});
    setAttrs('heroSlideImg', {src:lead.img, alt:lead.title, referrerpolicy:'no-referrer'});
    setText('heroSlideLabel',lead.sourceName);
    setText('heroSlideCategory',newsCaption(lead,now));
    setText('heroSlideTitle',lead.title);
    setText('heroSlideDesc',lead.description);
  }
  const slides = selectSaWireSlides(wire,now);
  const first = slides[0];
  if (first) {
    setText('saNewsSlideTitle',first.title);
    setText('saNewsSlideDesc',first.description || 'Read the source report.');
    setText('saNewsSlideCat','SOUTH AFRICA | '+first.sourceName.toUpperCase());
    setText('saNewsSlideTime',newsCaption(first,now));
    setText('saNewsSlideCount','1 / '+slides.length);
    setAttrs('saNewsSlideMediaBtn',{'aria-label':'Read report: '+first.title,
      'data-published-at':first.pubDate, 'data-source-url':first.link,
      'data-publisher':first.sourceName,'data-priority':first.priority});
    setAttrs('saNewsSlideImg',{src:first.img,alt:first.title});
  }
  return html;
}
