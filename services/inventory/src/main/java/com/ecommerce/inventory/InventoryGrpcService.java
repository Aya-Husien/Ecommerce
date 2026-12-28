package com.ecommerce.inventory;

import com.ecommerce.inventory.v1.GetStockRequest;
import com.ecommerce.inventory.v1.GetStockResponse;
import com.ecommerce.inventory.v1.InventoryServiceGrpc;
import com.ecommerce.inventory.v1.SetStockRequest;
import com.ecommerce.inventory.v1.SetStockResponse;
import com.ecommerce.inventory.v1.StockItem;
import io.grpc.Status;
import io.grpc.stub.StreamObserver;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.stereotype.Service;

@Service
class InventoryGrpcService extends InventoryServiceGrpc.InventoryServiceImplBase {

  private final StockRepository stock;

  InventoryGrpcService(StockRepository stock) {
    this.stock = stock;
  }

  @Override
  public void getStock(GetStockRequest request, StreamObserver<GetStockResponse> response) {
    List<UUID> ids =
        request.getProductIdsList().stream().map(InventoryGrpcService::toUuid).distinct().toList();
    Map<UUID, Integer> available = stock.findAvailable(ids);

    GetStockResponse.Builder body = GetStockResponse.newBuilder();
    for (UUID id : ids) {
      body.addItems(item(id, available.getOrDefault(id, 0)));
    }
    response.onNext(body.build());
    response.onCompleted();
  }

  @Override
  public void setStock(SetStockRequest request, StreamObserver<SetStockResponse> response) {
    UUID id = toUuid(request.getProductId());
    if (request.getAvailable() < 0) {
      throw invalid("available must not be negative");
    }
    stock.setAvailable(id, request.getAvailable());

    response.onNext(
        SetStockResponse.newBuilder().setItem(item(id, request.getAvailable())).build());
    response.onCompleted();
  }

  private static StockItem item(UUID id, int available) {
    return StockItem.newBuilder().setProductId(id.toString()).setAvailable(available).build();
  }

  private static UUID toUuid(String value) {
    try {
      return UUID.fromString(value);
    } catch (IllegalArgumentException error) {
      throw invalid("product_id must be a UUID");
    }
  }

  private static RuntimeException invalid(String message) {
    return Status.INVALID_ARGUMENT.withDescription(message).asRuntimeException();
  }
}
