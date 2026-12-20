// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

/// @title ضمان صفقات P2P في صُرّة
/// @notice يحجز مبلغ صفقة واحدة بين بائع ومشترٍ. المال لا يخرج من العقد إلا إلى المشتري أو البائع،
///         ورسوم المنصة فقط (سقفها MAX_FEE_BPS) عند التحرير للمشتري. لا توجد دالة تسحب المال لصُرّة.
///
/// دورة الصفقة:
///   Open  ← البائع يودع.
///         → Released : البائع يحرّر (أو بتوقيعه).
///         → Refunded : المشتري يلغي (أو بتوقيعه)، أو انتهت مهلة الدفع ولم يعلن المشتري أنه دفع (أي أحد يستدعيها).
///         → Paid     : المشتري يعلن «دفعت» (أو بتوقيعه). بعدها لا استرداد تلقائي للبائع.
///   Paid  → Released : البائع يحرّر.
///         → حكم المشرف لأحد الطرفين، بعد 24 ساعة على الأقل من «دفعت» (يرى الطرفان النزاع قبل أي حكم).
///         → Refunded : إن مرّ 90 يوماً بلا حكم ولا تحرير، يعود المبلغ للبائع (أي أحد يستدعيها).
///
/// المشرف عنوان منفصل (محفظة الأدمن)، يوقّع حكمه فقط؛ الخادم يمرّر التواقيع ويدفع الغاز بلا أي صلاحية.
interface IERC20 {
    function transfer(address to, uint256 v) external returns (bool);
    function transferFrom(address f, address to, uint256 v) external returns (bool);
    function balanceOf(address a) external view returns (uint256);
}

contract SarraEscrow {
    enum State { None, Open, Paid, Released, Refunded }

    struct Deal {
        address seller;
        address buyer;
        uint128 amount;     // ما يصل للمشتري
        uint128 fee;        // رسوم المنصة، تُخصم فقط عند التحرير للمشتري
        uint64 openedAt;
        uint64 paidAt;      // وقت إعلان المشتري «دفعت»
        uint32 payWindow;   // مهلة الدفع بالثواني
        State state;
    }

    IERC20 public immutable token;
    uint256 public constant MAX_FEE_BPS = 200;            // سقف الرسوم 2% من المبلغ الكامل (المبلغ + الرسوم)
    uint256 public constant RESOLVE_DELAY = 24 hours;     // لا حكم قبل مرور يوم على «دفعت»
    uint256 public constant ABANDON_AFTER = 90 days;      // نزاع بلا حكم ← يعود للبائع
    uint256 public constant ARBITER_DELAY = 2 days;       // تغيير المشرف يُعلن قبل تنفيذه بيومين
    uint32 public constant MIN_PAY_WINDOW = 10 minutes;
    uint32 public constant MAX_PAY_WINDOW = 1 days;

    address public owner;
    address public pendingOwner;
    address public arbiter;
    address public pendingArbiter;
    uint64 public pendingArbiterAt;
    address public feeRecipient;
    uint256 public maxDeal;      // أقصى مبلغ صفقة (المبلغ + الرسوم)
    bool public paused;          // يمنع فتح صفقات جديدة فقط

    mapping(bytes32 => Deal) public deals;

    bytes32 public immutable DOMAIN_SEPARATOR;
    bytes32 private constant RELEASE_TYPEHASH = keccak256("Release(bytes32 dealId)");
    bytes32 private constant CANCEL_TYPEHASH = keccak256("Cancel(bytes32 dealId)");
    bytes32 private constant PAID_TYPEHASH = keccak256("Paid(bytes32 dealId)");
    bytes32 private constant RESOLVE_TYPEHASH = keccak256("Resolve(bytes32 dealId,bool toBuyer)");

    event Opened(bytes32 indexed dealId, bytes32 indexed orderId, address indexed seller, address buyer, uint256 amount, uint256 fee, uint256 payWindow);
    event MarkedPaid(bytes32 indexed dealId);
    event Released(bytes32 indexed dealId, address by);
    event Refunded(bytes32 indexed dealId, address by);
    event Resolved(bytes32 indexed dealId, bool toBuyer);
    event ArbiterProposed(address arbiter, uint256 eta);
    event ArbiterSet(address arbiter);
    event FeeRecipientSet(address feeRecipient);
    event MaxDealSet(uint256 maxDeal);
    event PausedSet(bool paused);
    event OwnershipTransferStarted(address indexed previousOwner, address indexed newOwner);
    event OwnershipTransferred(address indexed previousOwner, address indexed newOwner);

    error NotAllowed();
    error BadInput();
    error BadState();
    error TooEarly();
    error TransferFailed();

    constructor(IERC20 token_, address arbiter_, address feeRecipient_, uint256 maxDeal_) {
        if (address(token_) == address(0) || arbiter_ == address(0) || feeRecipient_ == address(0) || maxDeal_ == 0) revert BadInput();
        token = token_; owner = msg.sender; arbiter = arbiter_; feeRecipient = feeRecipient_; maxDeal = maxDeal_;
        DOMAIN_SEPARATOR = keccak256(abi.encode(
            keccak256("EIP712Domain(string name,string version,uint256 chainId,address verifyingContract)"),
            keccak256("SarraEscrow"), keccak256("2"), block.chainid, address(this)));
    }

    function dealIdOf(bytes32 orderId, address seller) public pure returns (bytes32) {
        return keccak256(abi.encode(orderId, seller));
    }

    /// البائع يودع amount + fee بعد approve
    function open(bytes32 orderId, address buyer, uint128 amount, uint128 fee, uint32 payWindow) external returns (bytes32 id) {
        if (paused) revert NotAllowed();
        if (buyer == address(0) || buyer == msg.sender || amount == 0) revert BadInput();
        if (uint256(fee) * 10000 > (uint256(amount) + fee) * MAX_FEE_BPS) revert BadInput(); // نفس حساب الخادم: نسبة من المبلغ الكامل
        if (uint256(amount) + fee > maxDeal) revert BadInput();
        if (payWindow < MIN_PAY_WINDOW || payWindow > MAX_PAY_WINDOW) revert BadInput();
        id = dealIdOf(orderId, msg.sender);
        if (deals[id].state != State.None) revert BadState();
        deals[id] = Deal(msg.sender, buyer, amount, fee, uint64(block.timestamp), 0, payWindow, State.Open);
        // نتحقق مما وصل فعلاً (حماية من عملة تقتطع رسوماً عند التحويل)
        uint256 before = token.balanceOf(address(this));
        _pull(msg.sender, uint256(amount) + fee);
        if (token.balanceOf(address(this)) - before != uint256(amount) + fee) revert TransferFailed();
        emit Opened(id, orderId, msg.sender, buyer, amount, fee, payWindow);
    }

    // ---- البائع يحرّر للمشتري (مباشرة أو بتوقيعه، والخادم يدفع الغاز) ----
    function release(bytes32 id) external {
        if (msg.sender != deals[id].seller) revert NotAllowed();
        _toBuyer(id);
    }
    function releaseBySig(bytes32 id, bytes calldata sig) external {
        if (_signer(keccak256(abi.encode(RELEASE_TYPEHASH, id)), sig) != deals[id].seller) revert NotAllowed();
        _toBuyer(id);
    }

    // ---- المشتري يلغي ← كل المبلغ للبائع ----
    function cancel(bytes32 id) external {
        if (msg.sender != deals[id].buyer) revert NotAllowed();
        _toSeller(id);
    }
    function cancelBySig(bytes32 id, bytes calldata sig) external {
        if (_signer(keccak256(abi.encode(CANCEL_TYPEHASH, id)), sig) != deals[id].buyer) revert NotAllowed();
        _toSeller(id);
    }

    // ---- المشتري يعلن «دفعت»: يوقف الاسترداد التلقائي للبائع ----
    function markPaid(bytes32 id) external {
        if (msg.sender != deals[id].buyer) revert NotAllowed();
        _markPaid(id);
    }
    function markPaidBySig(bytes32 id, bytes calldata sig) external {
        if (_signer(keccak256(abi.encode(PAID_TYPEHASH, id)), sig) != deals[id].buyer) revert NotAllowed();
        _markPaid(id);
    }

    /// انتهت مهلة الدفع ولم يعلن المشتري أنه دفع ← يعود المبلغ للبائع (أي أحد يستدعيها، والمال لا يذهب إلا للبائع)
    function refundExpired(bytes32 id) external {
        Deal storage d = deals[id];
        if (d.state != State.Open) revert BadState();
        if (block.timestamp < uint256(d.openedAt) + d.payWindow) revert TooEarly();
        _toSeller(id);
    }

    /// حكم المشرف في صفقة أعلن فيها المشتري «دفعت»، بتوقيعه، وبعد 24 ساعة على الأقل
    function resolveBySig(bytes32 id, bool toBuyer, bytes calldata sig) external {
        if (_signer(keccak256(abi.encode(RESOLVE_TYPEHASH, id, toBuyer)), sig) != arbiter) revert NotAllowed();
        Deal storage d = deals[id];
        if (d.state != State.Paid) revert BadState();
        if (block.timestamp < uint256(d.paidAt) + RESOLVE_DELAY) revert TooEarly();
        emit Resolved(id, toBuyer);
        if (toBuyer) _toBuyer(id); else _toSeller(id);
    }

    /// نزاع بلا حكم ولا تحرير لمدة 90 يوماً ← يعود للبائع (أي أحد يستدعيها)
    function refundAbandoned(bytes32 id) external {
        Deal storage d = deals[id];
        if (d.state != State.Paid) revert BadState();
        if (block.timestamp < uint256(d.paidAt) + ABANDON_AFTER) revert TooEarly();
        _toSeller(id);
    }

    // ---- الإدارة: لا شيء هنا يحرّك أموال الصفقات ----
    function proposeArbiter(address a) external onlyOwner {
        if (a == address(0)) revert BadInput();
        pendingArbiter = a; pendingArbiterAt = uint64(block.timestamp + ARBITER_DELAY);
        emit ArbiterProposed(a, pendingArbiterAt);
    }
    function applyArbiter() external onlyOwner {
        if (pendingArbiter == address(0)) revert BadState();
        if (block.timestamp < pendingArbiterAt) revert TooEarly();
        arbiter = pendingArbiter; pendingArbiter = address(0); pendingArbiterAt = 0;
        emit ArbiterSet(arbiter);
    }
    function setFeeRecipient(address a) external onlyOwner { if (a == address(0)) revert BadInput(); feeRecipient = a; emit FeeRecipientSet(a); }
    function setMaxDeal(uint256 m) external onlyOwner { if (m == 0) revert BadInput(); maxDeal = m; emit MaxDealSet(m); }
    function setPaused(bool p) external onlyOwner { paused = p; emit PausedSet(p); }
    function transferOwnership(address n) external onlyOwner { pendingOwner = n; emit OwnershipTransferStarted(owner, n); }
    function acceptOwnership() external {
        if (msg.sender != pendingOwner) revert NotAllowed();
        emit OwnershipTransferred(owner, msg.sender); owner = msg.sender; pendingOwner = address(0);
    }
    modifier onlyOwner() { if (msg.sender != owner) revert NotAllowed(); _; }

    // ---- داخلي ----
    function _markPaid(bytes32 id) private {
        Deal storage d = deals[id];
        if (d.state != State.Open) revert BadState();
        d.state = State.Paid; d.paidAt = uint64(block.timestamp);
        emit MarkedPaid(id);
    }
    function _toBuyer(bytes32 id) private {
        Deal storage d = deals[id];
        State s = d.state;
        if (s != State.Open && s != State.Paid) revert BadState();
        d.state = State.Released;
        emit Released(id, msg.sender);
        _push(d.buyer, d.amount);
        if (d.fee > 0) _push(feeRecipient, d.fee);
    }
    function _toSeller(bytes32 id) private {
        Deal storage d = deals[id];
        State s = d.state;
        if (s != State.Open && s != State.Paid) revert BadState();
        d.state = State.Refunded;
        emit Refunded(id, msg.sender);
        _push(d.seller, uint256(d.amount) + d.fee);
    }
    function _signer(bytes32 structHash, bytes calldata sig) private view returns (address) {
        if (sig.length != 65) revert BadInput();
        bytes32 digest = keccak256(abi.encodePacked("\x19\x01", DOMAIN_SEPARATOR, structHash));
        bytes32 r; bytes32 s; uint8 v;
        assembly { r := calldataload(sig.offset) s := calldataload(add(sig.offset, 32)) v := byte(0, calldataload(add(sig.offset, 64))) }
        if (uint256(s) > 0x7FFFFFFFFFFFFFFFFFFFFFFFFFFFFFFF5D576E7357A4501DDFE92F46681B20A0) revert BadInput();
        address a = ecrecover(digest, v, r, s);
        if (a == address(0)) revert BadInput();
        return a;
    }
    function _pull(address from, uint256 v) private {
        (bool ok, bytes memory r) = address(token).call(abi.encodeCall(IERC20.transferFrom, (from, address(this), v)));
        if (!ok || (r.length > 0 && !abi.decode(r, (bool)))) revert TransferFailed();
    }
    function _push(address to, uint256 v) private {
        (bool ok, bytes memory r) = address(token).call(abi.encodeCall(IERC20.transfer, (to, v)));
        if (!ok || (r.length > 0 && !abi.decode(r, (bool)))) revert TransferFailed();
    }
}
