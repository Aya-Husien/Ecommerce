import { Column, Entity, PrimaryColumn } from 'typeorm';

@Entity('pending_reservations')
export class PendingReservation {
  @PrimaryColumn({ type: 'uuid', default: () => 'uuidv7()' })
  orderId: string;

  @Column({ type: 'timestamptz' })
  releaseAt: Date;
}
