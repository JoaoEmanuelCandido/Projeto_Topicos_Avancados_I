import { Component, signal } from '@angular/core';
import { TriagemChamadosComponent } from './chamados/triagem-chamados.component';
import { ChatStreamComponent } from './ia/chat-stream.component';

@Component({
  imports: [ChatStreamComponent, TriagemChamadosComponent],
  selector: 'app-root',
  styleUrl: './app.css',
  templateUrl: './app.html',
})
export class App {
  protected readonly abaAtiva = signal<'triagem' | 'stream'>('triagem');
}
