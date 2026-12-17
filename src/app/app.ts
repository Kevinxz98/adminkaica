import { Component, ElementRef, HostListener, ViewChild } from '@angular/core';
import { HttpClientModule } from '@angular/common/http';
import { ReactiveFormsModule } from '@angular/forms';
import { RouterOutlet } from '@angular/router';
import { SharedModule } from './shared/shared.module';
import { AppStateService } from './shared/services/app-state.service';
import { SessionIdleService } from './shared/services/session-idle.service';


@Component({
  selector: 'app-root',
  imports: [RouterOutlet, SharedModule, HttpClientModule, ReactiveFormsModule],
  templateUrl: './app.html',
  styleUrl: './app.scss'
})
export class App {
  title = 'Kaica';
  public isSpinner = true;

  ngOnInit(): void {

    this.appState.updateState({
      navigationStyles: 'vertical',
      layoutStyles: 'default-menu',
    });

    setTimeout(() => {
      this.isSpinner = false;
    },1000)
  }
  constructor(private appState : AppStateService, sessionIdle: SessionIdleService){
    this.appState.updateState();
    sessionIdle.start();
  }
  @ViewChild('progress', { static: false }) progressRef!: ElementRef;




  ngOnDestroy(): void {
    // Cleanup if necessary (though HostListener handles it automatically).
  }

  @HostListener('window:scroll', [])
  onScroll(): void {
    const scrollTop = document.documentElement.scrollTop || document.body.scrollTop;
    const scrollHeight = document.documentElement.scrollHeight - document.documentElement.clientHeight;
    const scrollPercent = (scrollTop / scrollHeight) * 100;

    if (this.progressRef) {
      this.progressRef.nativeElement.style.width = `${scrollPercent}%`;
    }
  }
}
