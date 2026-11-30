import { Injectable, MessageEvent } from '@nestjs/common';
import { asObservable, Observable, Subject } from 'rxjs';
import { DealStatus } from '@prisma/client';

export type AuctionWinner = {
  bidderId: string;
  username: string;
  price: string;
};

export type BidCountEvent = {
  type: 'bid.count';
  auctionId: string;
  bidCount: number;
};

export type AuctionClosedEvent = {
  type: 'auction.closed';
  auctionId: string;
  status: 'CLOSED' | 'CANCELLED';
  winner: AuctionWinner | null;
};

export type DealUpdatedEvent = {
  type: 'deal.updated';
  auctionId: string;
  dealId: string;
  status: DealStatus;
  acceptBy?: string;
};

export type AuctionEvent =
  | BidCountEvent
  | AuctionClosedEvent
  | DealUpdatedEvent;

@Injectable()
export class AuctionEventsService {
  private readonly subjects = new Map<string, Subject<MessageEvent>>();

  stream(auctionId: string): Observable<MessageEvent> {
    let subject = this.subjects.get(auctionId);
    if (!subject) {
      subject = new Subject<MessageEvent>();
      this.subjects.set(auctionId, subject);
    }
    return subject.asObservable();
  }

  emit(event: AuctionEvent): void {
    const subject = this.subjects.get(event.auctionId);
    if (!subject) return;
    subject.next({ data: event });
  }
}
