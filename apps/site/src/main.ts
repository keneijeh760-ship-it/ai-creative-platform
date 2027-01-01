import { startDemo } from './demo';
import { startFilm, startScrolled } from './film';
import './site.css';

const film = document.getElementById('film');
if (film) startFilm(film);
startScrolled();
const demo = document.getElementById('demo');
if (demo) startDemo(demo);
