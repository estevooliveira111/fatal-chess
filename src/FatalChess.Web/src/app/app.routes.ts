import { Routes } from '@angular/router';
import { Home } from './pages/home/home';
import { GamePage } from './pages/game/game-page';

export const routes: Routes = [
  { path: '', component: Home, title: 'Fatal Chess' },
  { path: 'game/:id', component: GamePage, title: 'Partida — Fatal Chess' },
  { path: '**', redirectTo: '' },
];
