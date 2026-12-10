// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

/// @title ضمان صفقات P2P في صُرّة
/// @notice يحجز مبلغ صفقة واحدة بين بائع ومشترٍ. المال لا يخرج من العقد إلا إلى:
///         المشتري (بعد تأكيد البائع أو بقرار المشرف)، أو البائع (إلغاء أو حسم لصالحه أو مهلة الأمان)،
///         ورسوم المنصة فقط بنسبة محددة سلفاً لا تتجاوز MAX_FEE_BPS وعند التحرير للمشتري فقط.
///         لا توجد أي دالة تسحب المال لصُرّة أو لعنوان آخر، ولا يستطيع المالك ولا المشرف ذلك.
interface IERC20 {
    function transfer(address to, uint256 v) external returns (bool);
    function transferFrom(address f, address to, uint256 v) external returns (bool);
}

contract SarraEscrow {
    enum State { None, Open, Disputed, Released, Refunded }

    struct Deal {
        address seller;
        address buyer;
        uint128 amount;   // ما يصل للمشتري
        uint128 fee;      // رسوم المنصة، تُخصم فقط عند التحرير للمشتري
        uint64 openedAt;
        State state;
    }

    IERC20 public immutable token;
    uint256 public constant MAX_FEE_BPS = 100;          // سقف الرسوم 1% مكتوب في الكود
    uint256 public constant SELLER_ESCAPE = 30 days;    // إن غابت صُرّة: البائع يسترد ما لم يُفتح نزاع

    address public owner;
    address public pendingOwner;
    address public arbiter;       // يحسم النزاع لأحد الطرفين فقط
    address public feeRecipient;
    bool public paused;           // يمنع فتح صفقات جديدة فقط، ولا يمس القائمة

    mapping(bytes32 => Deal) public deals;

    bytes32 public immutable DOMAIN_SEPARATOR;
    bytes32 private constant RELEASE_TYPEHASH = keccak256("Release(bytes32 dealId)");
    bytes32 private constant CANCEL_TYPEHASH = keccak256("Cancel(bytes32 dealId)");

    event Opened(bytes32 indexed dealId, bytes32 indexed orderId, address indexed seller, address buyer, uint256 amount, uint256 fee);
    event Released(bytes32 indexed dealId, address by);
    event Refunded(bytes32 indexed dealId, address by);
    event Disputed(bytes32 indexed dealId);
    event ArbiterSet(address arbiter);
    event FeeRecipientSet(address feeRecipient);
    event PausedSet(bool paused);
    event OwnershipTransferStarted(address indexed previousOwner, address indexed newOwner);
    event OwnershipTransferred(address indexed previousOwner, address indexed newOwner);

    error NotAllowed();
    error BadInput();
    error BadState();
    error TransferFailed();

    constructor(IERC20 token_, address arbiter_, address feeRecipient_) {
        if (address(token_) == address(0) || arbiter_ == address(0) || feeRecipient_ == address(0)) revert BadInput();
        token = token_; owner = msg.sender; arbiter = arbiter_; feeRecipient = feeRecipient_;
        DOMAIN_SEPARATOR = keccak256(abi.encode(
            keccak256("EIP712Domain(string name,string version,uint256 chainId,address verifyingContract)"),
            keccak256("SarraEscrow"), keccak256("1"), block.chainid, address(this)));
    }

    /// معرّف الصفقة يجمع رقم الطلب وعنوان البائع: لا يستطيع غيره حجز رقم طلبه
    function dealIdOf(bytes32 orderId, address seller) public pure returns (bytes32) {
        return keccak256(abi.encode(orderId, seller));
    }

    /// البائع يودع amount + fee بعد approve
    function open(bytes32 orderId, address buyer, uint128 amount, uint128 fee) external returns (bytes32 id) {
        if (paused) revert NotAllowed();
        if (buyer == address(0) || buyer == msg.sender || amount == 0) revert BadInput();
        if (uint256(fee) * 10000 > uint256(amount) * MAX_FEE_BPS) revert BadInput();
        id = dealIdOf(orderId, msg.sender);
        if (deals[id].state != State.None) revert BadState();
        deals[id] = Deal(msg.sender, buyer, amount, fee, uint64(block.timestamp), State.Open);
        _pull(msg.sender, uint256(amount) + fee);
        emit Opened(id, orderId, msg.sender, buyer, amount, fee);
    }

    // ---- التحرير للمشتري: البائع، أو أي أحد بتوقيع البائع (نحن ندفع الغاز)، أو المشرف في النزاع ----
    function release(bytes32 id) external {
        if (msg.sender != deals[id].seller) revert NotAllowed();
        _toBuyer(id);
    }
    function releaseBySig(bytes32 id, bytes calldata sig) external {
        if (_signer(RELEASE_TYPEHASH, id, sig) != deals[id].seller) revert NotAllowed();
        _toBuyer(id);
    }

    // ---- الإرجاع للبائع: المشتري يلغي (مباشرة أو بتوقيعه) ----
    function cancel(bytes32 id) external {
        if (msg.sender != deals[id].buyer) revert NotAllowed();
        _toSeller(id);
    }
    function cancelBySig(bytes32 id, bytes calldata sig) external {
        if (_signer(CANCEL_TYPEHASH, id, sig) != deals[id].buyer) revert NotAllowed();
        _toSeller(id);
    }

    // ---- النزاع: المشرف أو المشتري يجمّد مهلة البائع، والمشرف يحسم لأحد الطرفين فقط ----
    function dispute(bytes32 id) external {
        Deal storage d = deals[id];
        if (msg.sender != arbiter && msg.sender != d.buyer) revert NotAllowed();
        if (d.state != State.Open) revert BadState();
        d.state = State.Disputed;
        emit Disputed(id);
    }
    function resolve(bytes32 id, bool toBuyer) external {
        if (msg.sender != arbiter) revert NotAllowed();
        if (deals[id].state != State.Disputed) revert BadState();
        if (toBuyer) _toBuyer(id); else _toSeller(id);
    }

    /// مخرج أمان: إن مرّت 30 يوماً بلا نزاع (مثلاً توقفت صُرّة)، يسترد البائع ماله بنفسه
    function sellerEscape(bytes32 id) external {
        Deal storage d = deals[id];
        if (msg.sender != d.seller) revert NotAllowed();
        if (d.state != State.Open || block.timestamp < d.openedAt + SELLER_ESCAPE) revert BadState();
        _toSeller(id);
    }

    // ---- الإدارة: لا شيء هنا يحرّك أموال الصفقات ----
    function setArbiter(address a) external onlyOwner { if (a == address(0)) revert BadInput(); arbiter = a; emit ArbiterSet(a); }
    function setFeeRecipient(address a) external onlyOwner { if (a == address(0)) revert BadInput(); feeRecipient = a; emit FeeRecipientSet(a); }
    function setPaused(bool p) external onlyOwner { paused = p; emit PausedSet(p); }
    function transferOwnership(address n) external onlyOwner { pendingOwner = n; emit OwnershipTransferStarted(owner, n); }
    function acceptOwnership() external {
        if (msg.sender != pendingOwner) revert NotAllowed();
        emit OwnershipTransferred(owner, msg.sender); owner = msg.sender; pendingOwner = address(0);
    }
    modifier onlyOwner() { if (msg.sender != owner) revert NotAllowed(); _; }

    // ---- داخلي ----
    function _toBuyer(bytes32 id) private {
        Deal storage d = deals[id];
        State s = d.state;
        if (s != State.Open && s != State.Disputed) revert BadState();
        d.state = State.Released;
        emit Released(id, msg.sender);
        _push(d.buyer, d.amount);
        if (d.fee > 0) _push(feeRecipient, d.fee);
    }
    function _toSeller(bytes32 id) private {
        Deal storage d = deals[id];
        State s = d.state;
        if (s != State.Open && s != State.Disputed) revert BadState();
        d.state = State.Refunded;
        emit Refunded(id, msg.sender);
        _push(d.seller, uint256(d.amount) + d.fee);
    }
    function _signer(bytes32 typehash, bytes32 id, bytes calldata sig) private view returns (address) {
        if (sig.length != 65) revert BadInput();
        bytes32 digest = keccak256(abi.encodePacked("\x19\x01", DOMAIN_SEPARATOR, keccak256(abi.encode(typehash, id))));
        bytes32 r; bytes32 s; uint8 v;
        assembly { r := calldataload(sig.offset) s := calldataload(add(sig.offset, 32)) v := byte(0, calldataload(add(sig.offset, 64))) }
        // منع التوقيع المرن (malleability)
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
