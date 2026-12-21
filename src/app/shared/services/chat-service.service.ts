import { Injectable } from '@angular/core';
import { HttpClient, HttpParams, HttpHeaders } from '@angular/common/http';
import { Observable, BehaviorSubject, tap, catchError, throwError } from 'rxjs';


import { API_URL } from '../api-url';
export interface ChatbotInfo {
  id: number;
  name: string;
  color: string;
  avatar: string | null;
  description?: string;
}

export interface ChatSession {
  session_id: string;
  title: string;
  last_message: string;
  last_message_time: string;
  message_count: number;
  /** Respuestas fallidas dentro de la conversación. */
  error_count?: number;
  created_at: string;
  source: string;
  ip: string;
  // Campos para el template
  name: string;
  image: string;
  status: string;
  chatMsgUnread: boolean;
  time: string;
  chatbot: ChatbotInfo[];
}

export interface ChatMessage {
  id: number;
  content: string;
  sender: 'user' | 'bot';
  time: string;
  date: string;
  type: string;
  /** 'message', 'error' (el agente falló) o 'chatbot_disabled' (agente desactivado). */
  event_type?: string;
  /** Detalle técnico: el backend solo lo envía a administradores. */
  error?: { message: string; type: string | null };
}


@Injectable({
  providedIn: 'root',
})
export class ChatService {
  private apiUrl = `${API_URL}/chatbot-conversations`;

  constructor(private http: HttpClient) { }

   getConversations(chatbotId: number): Observable<{success: boolean, chatbot_id: number, chatbot: ChatbotInfo, conversations: ChatSession[]}> {
    let params = new HttpParams().set('chatbot_id', chatbotId.toString());
    return this.http.get<{success: boolean, chatbot_id: number, chatbot: ChatbotInfo, conversations: ChatSession[]}>(`${this.apiUrl}/conversations`, { params });
  }

  getSessionMessages(chatbotId: number, sessionId: string): Observable<{success: boolean, session_id: string, chatbot_id: number, messages: ChatMessage[]}> {
    let params = new HttpParams().set('chatbot_id', chatbotId.toString());
    return this.http.get<{success: boolean, session_id: string, chatbot_id: number, messages: ChatMessage[]}>(`${this.apiUrl}/conversations/${sessionId}/messages`, { params });
  }

}
