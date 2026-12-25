import { enableSharing } from '../story-sharing.js';

const article = document.querySelector('.news-article-shell');
if (article) enableSharing(article.querySelector('.story-share'), article.querySelector('h1').textContent);
