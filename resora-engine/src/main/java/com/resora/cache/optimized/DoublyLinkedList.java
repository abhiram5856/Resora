package com.resora.cache.optimized;

import java.util.ArrayList;
import java.util.List;

/** Sentinel doubly-linked list supporting O(1) append, unlink, head/tail removal, and reverse iteration. */
public class DoublyLinkedList {
    public static class Node {
        public final String key;
        public Integer value;
        public int freq = 1;
        public long expiresAtTick = Long.MAX_VALUE;
        Node prev, next;

        public Node(String key, Integer value) {
            this.key = key;
            this.value = value;
        }
    }

    private final Node head = new Node(null, null);
    private final Node tail = new Node(null, null);
    private int size;

    public DoublyLinkedList() {
        head.next = tail;
        tail.prev = head;
    }

    public void addLast(Node n) {
        n.prev = tail.prev;
        n.next = tail;
        tail.prev.next = n;
        tail.prev = n;
        size++;
    }

    public void remove(Node n) {
        n.prev.next = n.next;
        n.next.prev = n.prev;
        n.prev = null;
        n.next = null;
        size--;
    }

    public void moveToLast(Node n) {
        remove(n);
        addLast(n);
    }

    public Node removeFirst() {
        if (size == 0) return null;
        Node n = head.next;
        remove(n);
        return n;
    }

    public Node removeLast() {
        if (size == 0) return null;
        Node n = tail.prev;
        remove(n);
        return n;
    }

    public boolean isEmpty() { return size == 0; }
    public int size() { return size; }

    public void clear() {
        head.next = tail;
        tail.prev = head;
        size = 0;
    }

    public List<String> keys() {
        List<String> keys = new ArrayList<>(size);
        for (Node n = head.next; n != tail; n = n.next) keys.add(n.key);
        return keys;
    }

    public List<String> keysReversed() {
        List<String> keys = new ArrayList<>(size);
        for (Node n = tail.prev; n != head; n = n.prev) keys.add(n.key);
        return keys;
    }
}
