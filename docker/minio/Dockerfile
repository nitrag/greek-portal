# Docker Hub / Quay no longer publish minio images, so build the server (and the mc client) from source.
FROM golang:1.25-alpine AS build
RUN apk add --no-cache git
RUN go install github.com/minio/minio@latest && go install github.com/minio/mc@latest

FROM alpine:3.21
RUN apk add --no-cache ca-certificates
COPY --from=build /go/bin/minio /go/bin/mc /usr/local/bin/
EXPOSE 9000 9001
ENTRYPOINT ["minio"]
