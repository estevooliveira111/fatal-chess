import { Routes } from '@angular/router';
import { Home } from './pages/home/home';
import { GamePage } from './pages/game/game-page';
import { InvitePage } from './pages/invite/invite-page';

export const routes: Routes = [
  { path: '', component: Home, title: 'Fatal Chess' },
  { path: 'game/:id', component: GamePage, title: 'Partida — Fatal Chess' },
  { path: 'convite/:codigo', component: InvitePage, title: 'Convite — Fatal Chess' },
  { path: '**', redirectTo: '' },
];
