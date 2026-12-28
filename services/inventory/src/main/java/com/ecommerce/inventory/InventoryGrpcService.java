package com.ecommerce.inventory;

import com.ecommerce.inventory.v1.GetStockRequest;
import com.ecommerce.inventory.v1.GetStockResponse;
import com.ecommerce.inventory.v1.InventoryServiceGrpc;
import com.ecommerce.inventory.v1.ReleaseRequest;
import com.ecommerce.inventory.v1.ReleaseResponse;
import com.ecommerce.inventory.v1.ReservationItem;
import com.ecommerce.inventory.v1.ReserveRequest;
import com.ecommerce.inventory.v1.ReserveResponse;
import com.ecommerce.inventory.v1.SetStockRequest;
import com.ecommerce.inventory.v1.SetStockResponse;
import com.ecommerce.inventory.v1.StockItem;
import io.grpc.Status;
import io.grpc.stub.StreamObserver;
import java.util.List;
import java.util.Map;
import java.util.TreeMap;
import java.util.UUID;
import org.springframework.stereotype.Service;

@Service
class InventoryGrpcService extends InventoryServiceGrpc.InventoryServiceImplBase {

  private final StockRepository stock;
  private final ReservationService reservations;

  InventoryGrpcService(StockRepository stock, ReservationService reservations) {
    this.stock = stock;
    this.reservations = reservations;
  }

  @Override
  public void getStock(GetStockRequest request, StreamObserver<GetStockResponse> response) {
    List<UUID> ids =
        request.getProductIdsList().stream()
            .map(id -> toUuid(id, "product_id"))
            .distinct()
            .toList();
    response.onNext(GetStockResponse.newBuilder().addAllItems(stockOf(ids)).build());
    response.onCompleted();
  }

  @Override
  public void setStock(SetStockRequest request, StreamObserver<SetStockResponse> response) {
    UUID id = toUuid(request.getProductId(), "product_id");
    if (request.getAvailable() < 0) {
      throw invalid("available must not be negative");
    }
    stock.setAvailable(id, request.getAvailable());

    response.onNext(
        SetStockResponse.newBuilder().setItem(item(id, request.getAvailable())).build());
    response.onCompleted();
  }

  @Override
  public void reserve(ReserveRequest request, StreamObserver<ReserveResponse> response) {
    UUID orderId = toUuid(request.getOrderId(), "order_id");
    List<UUID> insufficient = tryReserve(orderId, toItems(request.getItemsList()));

    response.onNext(
        ReserveResponse.newBuilder()
            .setReserved(insufficient.isEmpty())
            .addAllInsufficient(stockOf(insufficient))
            .build());
    response.onCompleted();
  }

  @Override
  public void release(ReleaseRequest request, StreamObserver<ReleaseResponse> response) {
    reservations.release(toUuid(request.getOrderId(), "order_id"));

    response.onNext(ReleaseResponse.getDefaultInstance());
    response.onCompleted();
  }

  private List<UUID> tryReserve(UUID orderId, TreeMap<UUID, Integer> items) {
    try {
      return reservations.reserve(orderId, items);
    } catch (ReservationService.OrderReleasedException error) {
      throw Status.FAILED_PRECONDITION
          .withDescription("this order was already released")
          .asRuntimeException();
    }
  }

  private List<StockItem> stockOf(List<UUID> ids) {
    Map<UUID, Integer> available = stock.findAvailable(ids);
    return ids.stream().map(id -> item(id, available.getOrDefault(id, 0))).toList();
  }

  private static TreeMap<UUID, Integer> toItems(List<ReservationItem> requested) {
    if (requested.isEmpty()) {
      throw invalid("items must not be empty");
    }
    TreeMap<UUID, Integer> items = new TreeMap<>();
    for (ReservationItem item : requested) {
      if (item.getQuantity() < 1) {
        throw invalid("quantity must be positive");
      }
      if (items.put(toUuid(item.getProductId(), "product_id"), item.getQuantity()) != null) {
        throw invalid("a product must not be repeated");
      }
    }
    return items;
  }

  private static StockItem item(UUID id, int available) {
    return StockItem.newBuilder().setProductId(id.toString()).setAvailable(available).build();
  }

  private static UUID toUuid(String value, String field) {
    try {
      return UUID.fromString(value);
    } catch (IllegalArgumentException error) {
      throw invalid(field + " must be a UUID");
    }
  }

  private static RuntimeException invalid(String message) {
    return Status.INVALID_ARGUMENT.withDescription(message).asRuntimeException();
  }
}
