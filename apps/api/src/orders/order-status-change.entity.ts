import {
  Column,
  CreateDateColumn,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryColumn,
} from 'typeorm';
import { User } from '../users/user.entity.js';
import { Order, OrderStatus } from './order.entity.js';

@Entity('order_status_changes')
export class OrderStatusChange {
  @PrimaryColumn({ type: 'uuid', default: () => 'uuidv7()' })
  id: string;

  @Column({ type: 'uuid' })
  orderId: string;

  @ManyToOne(() => Order, { nullable: false, onDelete: 'CASCADE' })
  @JoinColumn({ name: 'order_id' })
  order: Order;

  @Column({ type: 'enum', enum: OrderStatus, enumName: 'orders_status_enum' })
  fromStatus: OrderStatus;

  @Column({ type: 'enum', enum: OrderStatus, enumName: 'orders_status_enum' })
  toStatus: OrderStatus;

  @Column({ type: 'uuid' })
  changedById: string;

  @ManyToOne(() => User, { nullable: false, onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'changed_by_id' })
  changedBy: User;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;
}
