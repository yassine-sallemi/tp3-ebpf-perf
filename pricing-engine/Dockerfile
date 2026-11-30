FROM golang:1.24-alpine AS build
WORKDIR /src
COPY go.mod *.go ./
RUN go test ./... && CGO_ENABLED=0 go build -o /pricing-engine .

FROM alpine:3.22
COPY --from=build /pricing-engine /pricing-engine
USER 65534
EXPOSE 8080
ENTRYPOINT ["/pricing-engine"]
