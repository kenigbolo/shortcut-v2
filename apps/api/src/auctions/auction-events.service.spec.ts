import { AuctionEvent, AuctionEventsService } from './auction-events.service.js';

describe('AuctionEventsService', () => {
  it('streams only events for the matching auction', () => {
    const events = new AuctionEventsService();
    const seen: AuctionEvent[] = [];
    const sub = events
      .stream('a1')
      .subscribe((message) => seen.push(message.data as AuctionEvent));
    events.emit({ type: 'bid.count', auctionId: 'a2', bidCount: 3 });
    events.emit({ type: 'bid.count', auctionId: 'a1', bidCount: 2 });
    expect(seen).toEqual([{ type: 'bid.count', auctionId: 'a1', bidCount: 2 }]);
    sub.unsubscribe();
  });

  it('never includes bid amounts in a close event payload', () => {
    const events = new AuctionEventsService();
    const seen: AuctionEvent[] = [];
    events.stream('a1').subscribe((message) => seen.push(message.data as AuctionEvent));
    events.emit({
      type: 'auction.closed',
      auctionId: 'a1',
      status: 'CLOSED',
      winner: { bidderId: 'u1', username: 'shipowner', price: '12000.00' },
    });
    expect(seen[0]).not.toHaveProperty('bids');
    expect(Object.keys(seen[0])).toEqual(['type', 'auctionId', 'status', 'winner']);
  });
});
