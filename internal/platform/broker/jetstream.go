package broker

import (
	"context"
	"fmt"
	"time"

	"github.com/nats-io/nats.go"
	"github.com/nats-io/nats.go/jetstream"
)

// Publisher publishes durable events with deduplication IDs.
type Publisher interface {
	Publish(ctx context.Context, subject, msgID string, payload []byte) error
}

// JetStream wraps a NATS JetStream connection for WorkQueue streams.
type JetStream struct {
	conn *nats.Conn
	js   jetstream.JetStream
}

func NewJetStream(url string) (*JetStream, error) {
	conn, err := nats.Connect(url,
		nats.Name("seatrush"),
		nats.MaxReconnects(-1),
		nats.ReconnectWait(time.Second),
	)
	if err != nil {
		return nil, fmt.Errorf("connect nats: %w", err)
	}

	js, err := jetstream.New(conn)
	if err != nil {
		conn.Close()
		return nil, fmt.Errorf("init jetstream: %w", err)
	}

	return &JetStream{conn: conn, js: js}, nil
}

func (j *JetStream) EnsureWorkQueueStream(ctx context.Context, name string, subjects []string, dupWindow time.Duration) (jetstream.Stream, error) {
	cfg := jetstream.StreamConfig{
		Name:       name,
		Subjects:   subjects,
		Retention:  jetstream.WorkQueuePolicy,
		Storage:    jetstream.FileStorage,
		Duplicates: dupWindow,
	}
	stream, err := j.js.CreateOrUpdateStream(ctx, cfg)
	if err != nil {
		return nil, fmt.Errorf("ensure stream %s: %w", name, err)
	}
	return stream, nil
}

func (j *JetStream) Publish(ctx context.Context, subject, msgID string, payload []byte) error {
	msg := nats.NewMsg(subject)
	msg.Data = payload
	if msgID != "" {
		msg.Header.Set(nats.MsgIdHdr, msgID)
	}
	if _, err := j.js.PublishMsg(ctx, msg); err != nil {
		return fmt.Errorf("publish %s (%s): %w", subject, msgID, err)
	}
	return nil
}

func (j *JetStream) JetStream() jetstream.JetStream {
	return j.js
}

func (j *JetStream) Close() {
	if j.conn != nil {
		j.conn.Close()
	}
}
